import { isBlobRef, type ArticleBlobRef } from '@atmo-dev/kit/articles-data';
import { imageUrl, postPath } from '../site.js';
import { IMAGE_PLACEHOLDERS, withOgRenderer } from './og/takumi.js';
import { loadThumbnail } from './og/thumbnail.js';

/** Bluesky refuses a link card's thumb above 1,000,000 bytes. */
export const THUMB_BYTES = 1_000_000;

/** One way of getting the card's image; `undefined` passes on to the next. */
export type ThumbSource = {
	name: string;
	load: () => Promise<ArticleBlobRef | undefined>;
};

/**
 * The first image a source gives. A failure is logged and the next is tried: a card without an
 * image is still posted.
 */
export async function chooseThumb(sources: ThumbSource[]): Promise<ArticleBlobRef | undefined> {
	for (const source of sources) {
		try {
			const thumb = await source.load();
			if (thumb) return thumb;
		} catch (cause) {
			console.error(`[thumb] ${source.name} failed`, cause);
		}
	}
	return undefined;
}

/** A post's link preview, as its own route serves it, and whether that is the site's static one. */
export async function loadOgCard(
	fetch: typeof globalThis.fetch,
	path: string
): Promise<{ bytes: Uint8Array; fallback: boolean }> {
	const response = await fetch(path, { signal: AbortSignal.timeout(20_000) });
	if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'image/png') {
		await response.body?.cancel();
		throw new Error(`Link preview unavailable (${response.status})`);
	}
	return {
		bytes: new Uint8Array(await response.arrayBuffer()),
		fallback: response.headers.get('x-og-fallback') === '1'
	};
}

const CARD = { width: 1200, height: 630 };

/** The card as a JPEG within Bluesky's limit; the PNG itself if it fits and JPEG fails. */
export async function cardJpeg(
	png: Uint8Array
): Promise<{ bytes: Uint8Array; type: 'image/jpeg' | 'image/png' }> {
	try {
		for (const quality of [85, 65]) {
			const bytes = await withOgRenderer((renderer) =>
				renderer.renderHtml(
					`<img src="${IMAGE_PLACEHOLDERS.card}" width="${CARD.width}" height="${CARD.height}" class="h-full w-full" />`,
					CARD,
					{ [IMAGE_PLACEHOLDERS.card]: png },
					{ format: 'jpeg', quality }
				)
			);
			if (bytes.byteLength <= THUMB_BYTES) return { bytes, type: 'image/jpeg' };
		}
	} catch (cause) {
		if (png.byteLength > THUMB_BYTES) throw cause;
		console.error('[thumb] JPEG conversion failed; using the PNG', cause);
	}
	if (png.byteLength > THUMB_BYTES) throw new Error('Link preview too large for a thumb');
	return { bytes: png, type: 'image/png' };
}

export type Client = {
	post(
		nsid: 'com.atproto.repo.uploadBlob',
		options: { input: Blob; signal?: AbortSignal }
	): Promise<{ ok: boolean; status: number; data: unknown }>;
};

/** Uploads an image to the viewer's account, as plain blob data. */
export async function uploadThumb(client: Client, bytes: Uint8Array, type: string) {
	const copy = new Uint8Array(bytes.byteLength);
	copy.set(bytes);
	const response = await client.post('com.atproto.repo.uploadBlob', {
		input: new Blob([copy], { type }),
		signal: AbortSignal.timeout(10_000)
	});
	const blob = (response.data as { blob?: unknown } | undefined)?.blob;
	if (!response.ok || !isBlobRef(blob))
		throw new Error(`Thumb upload refused (${response.status})`);
	return {
		$type: 'blob',
		ref: { $link: blob.ref.$link },
		mimeType: blob.mimeType,
		size: blob.size
	} satisfies ArticleBlobRef;
}

/**
 * Where a Bluesky link card's image comes from, best first: the post's link preview (which shows
 * its cover too), then its cover, in this account already or copied from the author's.
 */
export function thumbSources(
	client: Client | null | undefined,
	fetch: typeof globalThis.fetch,
	post: {
		did: string;
		rkey: string;
		publication: string;
		/** Whether the post has a link preview of its own, i.e. it was written here. */
		card?: boolean;
		/** The cover as a blob in the viewer's own account. */
		cover?: ArticleBlobRef;
		coverCid?: string;
	},
	{ retryMs = 1500 } = {}
): ThumbSource[] {
	if (!client) return [];
	const coverCid = post.cover?.ref.$link ?? post.coverCid;
	const sources: ThumbSource[] = [];
	if (post.card !== false)
		sources.push({
			name: 'link preview',
			load: async () => {
				const path = `${postPath(post.did, post)}/og.png`;
				let card = await loadOgCard(fetch, path);
				// The composer's preview may be drawing it right now, holding its lease.
				if (card.fallback) {
					await new Promise((resolve) => setTimeout(resolve, retryMs));
					card = await loadOgCard(fetch, path);
				}
				// The site's own card, when this post's could not be made: a cover is better.
				if (card.fallback && coverCid) {
					console.warn('[thumb] link preview unavailable; using the cover');
					return undefined;
				}
				const image = await cardJpeg(card.bytes);
				return uploadThumb(client, image.bytes, image.type);
			}
		});
	if (post.cover) sources.push({ name: 'cover blob', load: async () => post.cover });
	else if (coverCid)
		sources.push({
			name: 'cover',
			load: async () =>
				uploadThumb(
					client,
					await loadThumbnail(imageUrl(post.did, coverCid, 'thumbnail', 'jpeg'), {
						maxBytes: THUMB_BYTES
					}),
					'image/jpeg'
				)
		});
	return sources;
}
