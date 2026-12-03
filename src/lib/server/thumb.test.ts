import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { THUMB_BYTES, cardJpeg, chooseThumb, thumbSources, type Client } from './thumb.js';

const did = 'did:plc:alice';
const coverCid = 'bafkreifht2ins6adnobywsl3djz3fgmtsmfmzyopqztnlkgtfwhrz3qyjy';
const cover = {
	$type: 'blob' as const,
	ref: { $link: coverCid },
	mimeType: 'image/jpeg',
	size: 1000
};
const card = readFileSync('static/og.png');
const uploaded = {
	$type: 'blob',
	ref: { $link: 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy' },
	mimeType: 'image/jpeg',
	size: 5
};

function client(ok = true) {
	const post = vi.fn(async (_nsid: string, { input }: { input: Blob }) => ({
		ok,
		status: ok ? 200 : 400,
		data: ok ? { blob: { ...uploaded, mimeType: input.type, size: input.size } } : {}
	}));
	return { post, client: { post } as unknown as Client };
}
const png = (fallback = false) =>
	new Response(card, {
		headers: { 'Content-Type': 'image/png', ...(fallback ? { 'X-OG-Fallback': '1' } : {}) }
	});

afterEach(() => vi.restoreAllMocks());

describe('the image of a posted link card', () => {
	it('is the post’s link preview, as a JPEG within Bluesky’s limit, even with a cover', async () => {
		const { post, client: viewer } = client();
		const fetch = vi.fn(async () => png());
		const thumb = await chooseThumb(
			thumbSources(viewer, fetch, { did, rkey: 'rk', publication: 'blog', cover })
		);
		expect(fetch).toHaveBeenCalledWith(
			'/profile/did:plc:alice/publication/blog/article/rk/og.png',
			expect.anything()
		);
		expect(thumb?.mimeType).toBe('image/jpeg');
		expect(thumb?.size).toBeLessThanOrEqual(THUMB_BYTES);
		expect(post).toHaveBeenCalledTimes(1);
	}, 30000);

	it('falls back to the cover blob when the preview fails', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const fetch = vi.fn(async () => new Response('busy', { status: 503 }));
		const thumb = await chooseThumb(
			thumbSources(client().client, fetch, { did, rkey: 'rk', publication: 'blog', cover })
		);
		expect(thumb).toBe(cover);
		expect(error).toHaveBeenCalledWith('[thumb] link preview failed', expect.any(Error));
	});

	it('prefers the cover to the site’s static card, after one retry', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const fetch = vi.fn(async () => png(true));
		const sources = thumbSources(
			client().client,
			fetch,
			{ did, rkey: 'rk', publication: 'blog', cover },
			{ retryMs: 0 }
		);
		expect(await chooseThumb(sources)).toBe(cover);
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('uses the static card when there is no cover', async () => {
		const fetch = vi.fn(async () => png(true));
		const sources = thumbSources(
			client().client,
			fetch,
			{ did, rkey: 'rk', publication: 'blog' },
			{ retryMs: 0 }
		);
		expect((await chooseThumb(sources))?.ref.$link).toBe(
			'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy'
		);
	}, 30000);

	it('copies the cover of a post made elsewhere, which has no preview here', async () => {
		const { post, client: viewer } = client();
		const cdn = vi
			.spyOn(globalThis, 'fetch')
			.mockImplementation(
				async () => new Response(card, { headers: { 'Content-Type': 'image/jpeg' } })
			);
		const fetch = vi.fn();
		const thumb = await chooseThumb(
			thumbSources(viewer, fetch, { did, rkey: 'rk', publication: 'blog', card: false, coverCid })
		);
		expect(fetch).not.toHaveBeenCalled();
		expect(String(cdn.mock.calls[0][0])).toBe(
			`https://cdn.bsky.app/img/feed_thumbnail/plain/${did}/${coverCid}@jpeg`
		);
		expect(thumb?.mimeType).toBe('image/jpeg');
		expect(post).toHaveBeenCalledTimes(1);
	});

	it('is left out, with the failures logged, when nothing works', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('', { status: 404 }));
		const fetch = vi.fn(async () => png());
		const sources = thumbSources(client(false).client, fetch, {
			did,
			rkey: 'rk',
			publication: 'blog',
			coverCid
		});
		expect(await chooseThumb(sources)).toBeUndefined();
		expect(error).toHaveBeenCalledTimes(2);
		expect(thumbSources(undefined, fetch, { did, rkey: 'rk', publication: 'blog' })).toEqual([]);
	}, 30000);
});

describe('cardJpeg', () => {
	it('turns the 1200×630 PNG into a JPEG of the same size', async () => {
		const { bytes, type } = await cardJpeg(card);
		expect(type).toBe('image/jpeg');
		expect([...bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
		expect(bytes.byteLength).toBeLessThanOrEqual(THUMB_BYTES);
	}, 30000);
});
