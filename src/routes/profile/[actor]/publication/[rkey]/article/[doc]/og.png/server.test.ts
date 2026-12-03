import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { env } from 'cloudflare:workers';
import { testBucket, testDb, tinyPng } from '#lib/server/og/testing.js';

vi.mock('#lib/server/contrail/records.js', () => ({ getIndexed: vi.fn() }));
vi.mock('#lib/server/repo.js', () => ({
	loadActor: vi.fn(),
	loadProfile: vi.fn(),
	getAnyPublication: vi.fn()
}));

import { GET, HEAD } from './+server';
import { getIndexed } from '#lib/server/contrail/records.js';
import { getAnyPublication, loadActor, loadProfile } from '#lib/server/repo.js';

const did = 'did:plc:alice';
const mockIndexed = vi.mocked(getIndexed);
const mockPublication = vi.mocked(getAnyPublication);
const mockProfile = vi.mocked(loadProfile);
const coverCid = 'bafkreifht2ins6adnobywsl3djz3fgmtsmfmzyopqztnlkgtfwhrz3qyjy';
const cover = {
	$type: 'blob',
	ref: { $link: coverCid },
	mimeType: 'image/jpeg',
	size: 1000
};
function post(overrides: Record<string, unknown> = {}) {
	return {
		uri: `at://${did}/site.standard.document/rk-123`,
		did,
		rkey: 'rk-123',
		cid: 'bafyreiabc123',
		counts: undefined,
		value: {
			$type: 'site.standard.document',
			site: `at://${did}/site.standard.publication/blog`,
			title: 'Notes on writing in the open',
			publishedAt: '2026-11-15T12:00:00.000Z',
			content: { $type: 'blog.atmo.content.markdown', text: 'Hello.' },
			...overrides
		}
	};
}
const blog = (overrides: Record<string, unknown> = {}) =>
	({ rkey: 'blog', name: 'Field notes', count: 1, ...overrides }) as Awaited<
		ReturnType<typeof getAnyPublication>
	>;

let database: ReturnType<typeof testDb>;
let storage: ReturnType<typeof testBucket>;
const staticPng = readFileSync('static/og.png');
function evt(
	opts: {
		/** The address asked for, without `/og.png`. */
		path?: string;
		ifNoneMatch?: string;
		method?: string;
		disabled?: boolean;
		reserve?: string;
		userAgent?: string;
	} = {}
) {
	const url = new URL(
		`https://atmo.test${opts.path ?? `/profile/${did}/publication/blog/article/rk-123`}/og.png`
	);
	const request = new Request(url, {
		method: opts.method ?? 'GET',
		headers: {
			...(opts.ifNoneMatch ? { 'If-None-Match': opts.ifNoneMatch } : {}),
			...(opts.userAgent ? { 'User-Agent': opts.userAgent } : {})
		}
	});
	Object.assign(env, {
		DB: database.db,
		OG_IMAGES: storage.bucket,
		OG_DAILY_GENERATION_LIMIT: opts.disabled ? '0' : '20',
		OG_DAILY_NEW_POST_RESERVE: opts.reserve ?? '0',
		ASSETS: {
			fetch: vi.fn(
				async (request: Request) =>
					new Response(request.method === 'HEAD' ? null : staticPng, {
						headers: { 'Content-Type': 'image/png', ETag: '"static"', 'Cache-Control': 'immutable' }
					})
			)
		}
	});
	return {
		params: { actor: url.pathname.split('/')[2], rkey: url.pathname.split('/')[4], doc: 'rk-123' },
		url,
		request,
		fetch
	} as unknown as Parameters<typeof GET>[0];
}
const attempts = () =>
	database.sqlite.prepare('SELECT daily_attempts FROM og_generation_budget').get()?.daily_attempts;
const size = (png: ArrayBuffer) => {
	const view = new DataView(png);
	return [view.getUint32(16), view.getUint32(20)];
};

beforeEach(() => {
	for (const key of Object.keys(env)) Reflect.deleteProperty(env, key);
	database = testDb();
	storage = testBucket();
	vi.mocked(loadActor).mockResolvedValue({
		did,
		handle: 'alice.test',
		pds: 'https://pds.test'
	} as Awaited<ReturnType<typeof loadActor>>);
	mockProfile.mockResolvedValue({ did, handle: 'alice.test', displayName: 'Alice' });
	mockIndexed.mockResolvedValue(post());
	mockPublication.mockResolvedValue(blog());
});
afterEach(() => {
	database.sqlite.close();
	vi.clearAllMocks();
	vi.restoreAllMocks();
});

describe('article OG route', () => {
	it('renders a 1200×630 PNG without a cover or the network, stores it, and serves it again', async () => {
		const network = vi.spyOn(globalThis, 'fetch');
		const res = await GET(evt());
		expect(res.status).toBe(200);
		expect(res.headers.get('content-type')).toBe('image/png');
		expect(res.headers.get('cache-control')).toBe('no-store');
		expect(res.headers.get('etag')).toMatch(/^W\/"v1-/);
		expect(res.headers.get('x-og-fallback')).toBeNull();
		const png = await res.arrayBuffer();
		expect([...new Uint8Array(png).slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
		expect(size(png)).toEqual([1200, 630]);
		expect(png.byteLength).toBeGreaterThan(1000);
		expect(storage.objects.size).toBe(1);
		expect(network).not.toHaveBeenCalled();
		expect(await (await GET(evt())).arrayBuffer()).toEqual(png);
		expect(attempts()).toBe(1);
	}, 30000);

	it('puts the cover on the card, loaded as JPEG from the image CDN', async () => {
		const plain = await (await GET(evt())).arrayBuffer();
		const cdn = vi
			.spyOn(globalThis, 'fetch')
			.mockImplementation(
				async () => new Response(staticPng, { headers: { 'Content-Type': 'image/png' } })
			);
		mockIndexed.mockResolvedValue(post({ coverImage: cover }));
		const res = await GET(evt());
		const png = await res.arrayBuffer();
		expect(res.headers.get('x-og-fallback')).toBeNull();
		expect(size(png)).toEqual([1200, 630]);
		expect(Buffer.from(png).equals(Buffer.from(plain))).toBe(false);
		expect(cdn.mock.calls.map(([url]) => String(url)).sort()).toEqual([
			`https://cdn.bsky.app/img/avatar_thumbnail/plain/${did}/${coverCid}@jpeg`,
			`https://cdn.bsky.app/img/feed_thumbnail/plain/${did}/${coverCid}@jpeg`
		]);
		expect(storage.objects.size).toBe(2);
	}, 30000);

	it('serves the static preview, and stores nothing, when the cover cannot be loaded', async () => {
		vi.spyOn(globalThis, 'fetch').mockImplementation(
			async () => new Response('gone', { status: 404 })
		);
		mockIndexed.mockResolvedValue(post({ coverImage: cover }));
		const res = await GET(evt());
		expect(res.headers.get('x-og-fallback')).toBe('1');
		expect(storage.objects.size).toBe(0);
	}, 30000);

	it('makes a new card when the title, the publication or the author is renamed', async () => {
		const etag = async () => (await GET(evt())).headers.get('etag');
		const first = await etag();
		expect(await etag()).toBe(first);
		mockPublication.mockResolvedValue(blog({ name: 'Journal' }));
		const renamed = await etag();
		expect(renamed).not.toBe(first);
		mockProfile.mockResolvedValue({ did, handle: 'alice.test', displayName: 'Alice B.' });
		const author = await etag();
		expect(author).not.toBe(renamed);
		mockIndexed.mockResolvedValue(post({ title: 'Another title' }));
		expect(await etag()).not.toBe(author);
		expect(storage.objects.size).toBe(4);
	}, 30000);

	it('renders HTML in a title as text, never as markup', async () => {
		const network = vi.spyOn(globalThis, 'fetch');
		mockIndexed.mockResolvedValue(post({ title: '<img src="https://evil.test/x"> & <b>bold</b>' }));
		const res = await GET(evt());
		await res.arrayBuffer();
		expect(res.headers.get('x-og-fallback')).toBeNull();
		expect(network).not.toHaveBeenCalled();
	}, 30000);

	it('returns 304 for matching validators without rendering or spending budget', async () => {
		storage.objects.set('seed', tinyPng);
		const etag = (await GET(evt({ disabled: true, ifNoneMatch: '*' }))).headers.get('etag')!;
		for (const validator of [etag, etag.replace('W/', ''), '"old", ' + etag, '*']) {
			const res = await GET(evt({ ifNoneMatch: validator }));
			expect(res.status).toBe(304);
			expect(res.body).toBeNull();
		}
		expect(storage.objects.size).toBe(1);
		expect(attempts()).toBe(0);
	});

	it('uses a short-lived static preview when disabled, without the post’s ETag', async () => {
		const res = await GET(evt({ disabled: true, ifNoneMatch: '"old-post"' }));
		expect(res.status).toBe(200);
		expect(res.headers.get('x-og-fallback')).toBe('1');
		expect(res.headers.get('etag')).toBeNull();
		expect(res.headers.get('cache-control')).toBe('public, max-age=60, s-maxage=60');
		expect(Buffer.from(await res.arrayBuffer())).toEqual(staticPng);
		expect(storage.objects.size).toBe(0);
	});

	it('keeps the last slots of a day for posts published that day', async () => {
		vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-16T12:00:00Z'));
		expect((await GET(evt({ reserve: '20' }))).headers.get('x-og-fallback')).toBe('1');
		mockIndexed.mockResolvedValue(post({ publishedAt: '2026-11-16T01:00:00.000Z' }));
		expect((await GET(evt({ reserve: '20' }))).headers.get('x-og-fallback')).toBeNull();
		expect(storage.objects.size).toBe(1);
	}, 30000);

	it('does not let a crawler generate a card', async () => {
		const res = await GET(evt({ userAgent: 'PetalBot/1.0' }));
		expect(res.headers.get('x-og-fallback')).toBe('1');
		expect(storage.objects.size).toBe(0);
		expect(attempts()).toBe(0);
	});

	it('HEAD does not generate a PNG on a miss', async () => {
		const res = await HEAD(evt({ method: 'HEAD' }));
		expect(res.status).toBe(200);
		expect(res.body).toBeNull();
		expect(storage.objects.size).toBe(0);
		expect(attempts()).toBe(0);
	});

	it.each([
		['a handle', '/profile/alice.test/publication/blog/article/rk-123'],
		['another publication', `/profile/${did}/publication/other/article/rk-123`]
	])('sends %s to the one address, without rendering', async (_name, path) => {
		const outcome = await (async () => GET(evt({ path })))().catch((cause: unknown) => cause);
		expect(outcome).toMatchObject({
			status: 308,
			location: `/profile/${did}/publication/blog/article/rk-123/og.png`
		});
		expect(storage.objects.size).toBe(0);
		expect(attempts() ?? 0).toBe(0);
	});

	it('404s a missing post, one without a publication, and one made elsewhere', async () => {
		mockIndexed.mockResolvedValue(undefined as unknown as ReturnType<typeof post>);
		await expect(GET(evt())).rejects.toMatchObject({ status: 404 });
		mockIndexed.mockResolvedValue(post());
		mockPublication.mockResolvedValue(null);
		await expect(GET(evt())).rejects.toMatchObject({ status: 404 });
		mockPublication.mockResolvedValue(blog({ url: 'https://alice.example' }));
		await expect(GET(evt())).rejects.toMatchObject({ status: 404 });
		expect(storage.objects.size).toBe(0);
	});

	it('falls back to static preview without spending quota when strict profile lookup fails', async () => {
		mockProfile.mockRejectedValueOnce(new Error('AppView 503'));
		const res = await GET(evt());
		expect(res.status).toBe(200);
		expect(res.headers.get('x-og-fallback')).toBe('1');
		expect(storage.objects.size).toBe(0);
		expect(attempts()).toBe(0);
	});

	it('falls back to static preview for self-labeled adult or hidden posts', async () => {
		mockIndexed.mockResolvedValue(
			post({
				labels: {
					$type: 'com.atproto.label.defs#selfLabels',
					values: [{ val: 'porn' }]
				}
			})
		);
		const res = await GET(evt());
		expect(res.status).toBe(200);
		expect(res.headers.get('x-og-fallback')).toBe('1');
		expect(storage.objects.size).toBe(0);
		expect(attempts()).toBe(0);
	});
});
