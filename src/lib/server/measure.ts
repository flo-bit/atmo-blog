import type { Dimensions } from '../sized.js';
import { imageUrl } from '../site.js';

// The size of uploaded images whose record does not say: read from the head of the image
// Bluesky's CDN serves, once per version of a post, and kept in the edge cache.

/** Width and height in a WebP file's header, or nothing if it is not one. */
export function webpSize(bytes: Uint8Array): Dimensions | undefined {
	const text = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
	if (bytes.length < 30 || text(0, 4) !== 'RIFF' || text(8, 12) !== 'WEBP') return undefined;
	const b = bytes;
	const size = (width: number, height: number) =>
		width > 0 && height > 0 ? { width, height } : undefined;
	switch (text(12, 16)) {
		case 'VP8 ':
			return size(((b[27] << 8) | b[26]) & 0x3fff, ((b[29] << 8) | b[28]) & 0x3fff);
		case 'VP8L':
			if (b[20] !== 0x2f) return undefined;
			return size(
				1 + (((b[22] & 0x3f) << 8) | b[21]),
				1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6))
			);
		case 'VP8X':
			return size(
				1 + (b[24] | (b[25] << 8) | (b[26] << 16)),
				1 + (b[27] | (b[28] << 8) | (b[29] << 16))
			);
	}
	return undefined;
}

/** Reads only as far as the header, then lets the rest of the image go. */
async function head(response: Response, length = 64): Promise<Uint8Array> {
	const reader = response.body?.getReader();
	if (!reader) return new Uint8Array();
	const bytes = new Uint8Array(length);
	let filled = 0;
	try {
		while (filled < length) {
			const { done, value } = await reader.read();
			if (done || !value) break;
			const part = value.subarray(0, length - filled);
			bytes.set(part, filled);
			filled += part.length;
		}
	} finally {
		reader.cancel().catch(() => {});
	}
	return bytes.subarray(0, filled);
}

/** At most this many images are measured for a page, the first ones in it. */
export const MEASURE_LIMIT = 24;
/** How long a page waits for them. */
const BUDGET_MS = 1500;
const MONTH = 30 * 24 * 60 * 60;
const HOUR = 60 * 60;

type Fetch = typeof fetch;

/**
 * The size of each image `cid` of `did`, read from its full-size version on Bluesky's CDN
 * (the original size). Images that could not be measured in time are left out.
 */
export async function measureImages(
	did: string,
	cids: readonly string[],
	fetcher: Fetch = fetch
): Promise<Record<string, Dimensions>> {
	const sizes: Record<string, Dimensions> = {};
	const signal = AbortSignal.timeout(BUDGET_MS);
	await Promise.all(
		[...new Set(cids)].slice(0, MEASURE_LIMIT).map(async (cid) => {
			try {
				const response = await fetcher(imageUrl(did, cid, 'full'), { signal });
				if (!response.ok) {
					response.body?.cancel().catch(() => {});
					return;
				}
				const size = webpSize(await head(response));
				if (size) sizes[cid] = size;
			} catch {
				// Too slow or unreachable: shown without its size.
			}
		})
	);
	return sizes;
}

/**
 * `measureImages`, kept in the edge cache under `key` (which names this version of the post):
 * a month when every image was measured, an hour when some were not, so they are tried again.
 */
export async function cachedImageSizes(
	key: string | undefined,
	did: string,
	cids: readonly string[],
	fetcher: Fetch = fetch
): Promise<Record<string, Dimensions>> {
	const wanted = [...new Set(cids)];
	if (!wanted.length) return {};
	const cache =
		key && typeof caches !== 'undefined' && 'default' in caches
			? (caches as unknown as { default: Cache }).default
			: undefined;
	const request = new Request(`https://edge-cache.internal/${encodeURIComponent(`sizes/${key}`)}`);
	if (cache) {
		const hit = await cache.match(request).catch(() => undefined);
		if (hit) {
			try {
				return (await hit.json()) as Record<string, Dimensions>;
			} catch {
				// Unreadable: measured again.
			}
		}
	}
	const sizes = await measureImages(did, wanted, fetcher);
	const measured = Object.keys(sizes).length;
	if (cache && measured)
		await cache
			.put(
				request,
				new Response(JSON.stringify(sizes), {
					headers: {
						'content-type': 'application/json',
						'cache-control': `max-age=${measured === Math.min(wanted.length, MEASURE_LIMIT) ? MONTH : HOUR}`
					}
				})
			)
			.catch(() => {});
	return sizes;
}
