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

import { GET, OPTIONS, fallback } from './+server.js';

const get = (path: string, query = '') =>
	GET({
		params: { path },
		url: new URL(`https://atmo.blog/xrpc/${path}${query}`)
	} as never) as Promise<Response>;

beforeEach(() => {
	state.calls = 0;
});

describe('/xrpc', () => {
	it('answers listDiscover for any origin, publicly cacheable', async () => {
		const res = await get('blog.atmo.index.document.listDiscover', '?limit=10');
		expect(res.status).toBe(200);
		expect(res.headers.get('access-control-allow-origin')).toBe('*');
		expect(res.headers.get('cache-control')).toBe('public, max-age=60, s-maxage=60');
		expect(res.headers.get('content-type')).toBe('application/json');
		expect(res.headers.get('x-robots-tag')).toBe('noindex');
		expect(await res.json()).toEqual({ records: [], cursor: 'next' });
	});

	it('answers listHot with a longer cache', async () => {
		const res = await get('blog.atmo.index.document.listHot');
		expect(res.status).toBe(200);
		expect(res.headers.get('cache-control')).toBe('public, max-age=300, s-maxage=300');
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

	it('allows preflight from any origin, GET only', async () => {
		const res = (await OPTIONS({} as never)) as Response;
		expect(res.status).toBe(204);
		expect(res.headers.get('access-control-allow-origin')).toBe('*');
		expect(res.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS');
	});

	it('refuses other methods, without CORS', async () => {
		const res = (await fallback({} as never)) as Response;
		expect(res.status).toBe(405);
		expect(res.headers.get('access-control-allow-origin')).toBeNull();
	});
});
