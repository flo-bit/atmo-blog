import { error } from '@sveltejs/kit';
import { loadActor } from '#lib/server/repo.js';
import { ARTICLE_IMAGE_TYPES, ARTICLE_LIMITS, isCid } from '@atmo-dev/kit/articles-data';
import type { RequestHandler } from './$types';

const MAX_IMAGE_BYTES = ARTICLE_LIMITS.imageBytes;

/** An image uploaded for a post, from wherever its author's records are kept. */
export const GET: RequestHandler = async ({ params, platform, request }) => {
	if (!isCid(params.cid)) error(404, 'Not found');
	const cache = platform?.caches?.default;
	const cached = await cache?.match(request.url);
	if (cached) return cached;

	const actor = await loadActor(params.actor);
	const url = new URL('/xrpc/com.atproto.sync.getBlob', actor.pds);
	url.searchParams.set('did', actor.did);
	url.searchParams.set('cid', params.cid);
	const upstream = await fetch(url, { signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
	// Servers answer 400 as well as 404 for a blob they do not have.
	const missing = upstream?.status === 400 || upstream?.status === 404;
	if (!upstream?.ok || !upstream.body) error(missing ? 404 : 502, 'Not found');

	// Only images, and never as a page: this is the site's own origin.
	const type = upstream.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
	const length = Number(upstream.headers.get('content-length') ?? 0);
	if (!ARTICLE_IMAGE_TYPES.includes(type) || length > MAX_IMAGE_BYTES) {
		await upstream.body.cancel();
		error(404, 'Not found');
	}
	// The advertised length may be missing or wrong: count what actually arrives.
	const reader = upstream.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_IMAGE_BYTES) {
			await reader.cancel();
			error(404, 'Not found');
		}
		chunks.push(value);
	}
	const response = new Response(new Blob(chunks as BlobPart[]), {
		headers: {
			'content-type': type,
			'content-length': String(size),
			'cache-control': 'public, max-age=31536000, immutable',
			'content-security-policy': "default-src 'none'; sandbox",
			'x-content-type-options': 'nosniff',
			'cross-origin-resource-policy': 'cross-origin'
		}
	});
	if (cache) platform.ctx.waitUntil(cache.put(request.url, response.clone()));
	return response;
};
