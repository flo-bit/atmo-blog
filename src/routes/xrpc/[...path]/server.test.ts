import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ calls: 0 }));
vi.mock('#lib/server/contrail/runtime.js', () => ({
	index: async () => ({ db: {}, contrail: {} })
}));
vi.mock('#lib/server/api.js', async (original) => ({
	...(await original<typeof import('#lib/server/api.js')>()),
	listDiscover: async () => {
		state.calls++;
		return { records: [], cursor: 'next' };
	},
	listHot: async () => {
		state.calls++;
		return { records: [] };
	}
}));

import { env } from 'cloudflare:workers';
import { GET, OPTIONS, fallback } from './+server.js';

const limiter = { allowed: true, keys: [] as string[] };
(env as unknown as { API_LIMIT: unknown }).API_LIMIT = {
	limit: async ({ key }: { key: string }) => {
		limiter.keys.push(key);
		return { success: limiter.allowed };
	}
};

const get = (path: string, query = '') =>
	GET({
		params: { path },
		url: new URL(`https://atmo.blog/xrpc/${path}${query}`),
		getClientAddress: () => '203.0.113.7'
	} as never) as Promise<Response>;

beforeEach(() => {
	state.calls = 0;
	limiter.allowed = true;
	limiter.keys.length = 0;
});

describe('/xrpc', () => {
	it('answers listDiscover for any origin, publicly cacheable', async () => {
		const res = await get('blog.atmo.index.document.listDiscover', '?limit=10');
		expect(res.status).toBe(200);
		expect(res.headers.get('access-control-allow-origin')).toBe('*');
		expect(res.headers.get('cache-control')).toBe('public, max-age=30, s-maxage=60');
		expect(res.headers.get('content-type')).toBe('application/json');
		expect(res.headers.get('x-robots-tag')).toBe('noindex');
		expect(await res.json()).toEqual({ records: [], cursor: 'next' });
	});

	it('answers listHot with a longer cache', async () => {
		const res = await get('blog.atmo.index.document.listHot');
		expect(res.status).toBe(200);
		expect(res.headers.get('cache-control')).toBe('public, max-age=30, s-maxage=300');
	});

	it('refuses bad parameters without reading the index', async () => {
		const res = await get('blog.atmo.index.document.listDiscover', '?limit=500');
		expect(res.status).toBe(400);
		expect(((await res.json()) as { error: string }).error).toBe('InvalidRequest');
		expect(res.headers.get('access-control-allow-origin')).toBe('*');
		expect(state.calls).toBe(0);
	});

	it.each([
		'blog.atmo.index.document.listRecords',
		'blog.atmo.index.document.getRecord',
		'blog.atmo.index.settings.listRecords',
		'blog.atmo.index.getProfile',
		'blog.atmo.index.getCursor',
		'nothing'
	])('does not expose %s', async (path) => {
		const res = await get(path);
		expect(res.status).toBe(404);
		expect(state.calls).toBe(0);
	});

	it('limits each client address, with Retry-After readable cross-origin', async () => {
		await get('blog.atmo.index.document.listHot');
		expect(limiter.keys).toEqual(['203.0.113.7']);
		limiter.allowed = false;
		const res = await get('blog.atmo.index.document.listDiscover');
		expect(res.status).toBe(429);
		expect(res.headers.get('retry-after')).toBe('60');
		expect(res.headers.get('access-control-allow-origin')).toBe('*');
		expect(res.headers.get('access-control-expose-headers')).toBe('retry-after');
		expect(res.headers.get('cache-control')).toBe('no-store');
		expect(state.calls).toBe(1);
	});

	it('caches the answer for unknown methods for five minutes', async () => {
		const res = await get('blog.atmo.index.document.listRecords');
		expect(res.headers.get('cache-control')).toBe('public, max-age=300');
		expect(limiter.keys).toEqual([]);
	});

	it('answers preflight for unknown methods with 404', async () => {
		const res = (await OPTIONS({
			params: { path: 'blog.atmo.index.getProfile' }
		} as never)) as Response;
		expect(res.status).toBe(404);
		expect(res.headers.get('access-control-allow-origin')).toBeNull();
	});

	it('allows preflight from any origin, GET only', async () => {
		const res = (await OPTIONS({
			params: { path: 'blog.atmo.index.document.listHot' }
		} as never)) as Response;
		expect(res.status).toBe(204);
		expect(res.headers.get('access-control-allow-origin')).toBe('*');
		expect(res.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS');
	});

	it('refuses other methods, without CORS', async () => {
		const res = (await fallback({} as never)) as Response;
		expect(res.status).toBe(405);
		expect(res.headers.get('access-control-allow-origin')).toBeNull();
	});

	it('serves repeats from the edge cache, under the parameters in one order', async () => {
		const store = new Map<string, Response>();
		vi.stubGlobal('caches', {
			default: {
				// As Cloudflare does: a hit comes back with the zone's browser TTL.
				match: async (key: Request) => {
					const stored = store.get(key.url)?.clone();
					if (!stored) return undefined;
					const headers = new Headers(stored.headers);
					headers.set('cache-control', 'public, max-age=14400, s-maxage=60');
					headers.set('cf-cache-status', 'HIT');
					return new Response(stored.body, { status: stored.status, headers });
				},
				put: async (key: Request, res: Response) => void store.set(key.url, res)
			}
		});
		try {
			const path = 'blog.atmo.index.document.listDiscover';
			await get(path, '?limit=10&profiles=true');
			const res = await get(path, '?profiles=true&limit=10');
			expect(state.calls).toBe(1);
			expect(res.status).toBe(200);
			expect(res.headers.get('access-control-allow-origin')).toBe('*');
			expect(res.headers.get('cf-cache-status')).toBe('HIT');
			expect(res.headers.get('cache-control')).toBe('public, max-age=30, s-maxage=60');
			const hot = 'blog.atmo.index.document.listHot';
			await get(hot);
			expect((await get(hot)).headers.get('cache-control')).toBe(
				'public, max-age=30, s-maxage=300'
			);
			await get(path, '?limit=11&profiles=true');
			expect(state.calls).toBe(3);
			expect(store.get([...store.keys()][0])!.headers.get('cache-control')).toBe(
				'public, max-age=60'
			);
			// Errors are not stored.
			expect([...store.keys()]).toHaveLength(3);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
