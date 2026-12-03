import { describe, expect, it, vi } from 'vitest';

const authHandle = vi.hoisted(() => vi.fn());
vi.mock('#lib/atproto/index.js', () => ({ getAuth: () => ({ handle: authHandle }) }));

import { handle } from './hooks.server.js';

function run(options: {
	path?: string;
	did?: string | null;
	readHere?: boolean;
	responseHeaders?: Record<string, string>;
}) {
	const headers = new Headers({
		'content-type': 'text/html; charset=utf-8',
		...options.responseHeaders
	});
	authHandle.mockResolvedValueOnce(new Response('ok', { headers }));
	const event = {
		url: new URL(`https://atmo.blog${options.path ?? '/'}`),
		locals: { did: options.did ?? null },
		cookies: { get: (name: string) => (name === 'read-here' && options.readHere ? '1' : undefined) }
	};
	return handle({ event, resolve: vi.fn() } as never);
}

describe('hooks.server security and caching headers', () => {
	it('adds baseline security headers and Vary: Cookie on anonymous HTML', async () => {
		const res = await run({ path: '/profile/alice/article/1' });
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
		expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
		expect(res.headers.get('x-frame-options')).toBe('DENY');
		expect(res.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
		expect(res.headers.get('vary')).toBe('Cookie');
	});

	it('marks signed-in, read-here, and private routes private, no-store', async () => {
		for (const opts of [
			{ path: '/', did: 'did:plc:alice' },
			{ path: '/discover', readHere: true },
			{ path: '/settings' },
			{ path: '/write/new' },
			{ path: '/profile/did:plc:alice/publication/blog/article/1/edit' },
			{ path: '/', responseHeaders: { 'set-cookie': 'session=abc; Path=/' } }
		]) {
			const res = await run(opts);
			expect(res.headers.get('cache-control')).toBe('private, no-store');
		}
	});

	it('sends the former address to the new one without running the app', async () => {
		authHandle.mockClear();
		const event = { url: new URL('https://dev.atmo.blog/profile/alice/article/1?x=1') };
		const res = await handle({ event, resolve: vi.fn() } as never);
		expect(res.status).toBe(308);
		expect(res.headers.get('location')).toBe('https://atmo.blog/profile/alice/article/1?x=1');
		expect(authHandle).not.toHaveBeenCalled();
	});

	it('lets a permanent redirect be kept for an hour, not for good, and not when signed in', async () => {
		const redirect = (did?: string) => {
			authHandle.mockResolvedValueOnce(
				new Response(null, { status: 308, headers: { location: '/there' } })
			);
			const event = {
				url: new URL('https://atmo.blog/profile/alice.test/article/1'),
				locals: { did: did ?? null },
				cookies: { get: () => undefined }
			};
			return handle({ event, resolve: vi.fn() } as never);
		};
		expect((await redirect()).headers.get('cache-control')).toBe('public, max-age=3600');
		expect((await redirect('did:plc:alice')).headers.get('cache-control')).toBe(
			'private, no-store'
		);
	});

	it('preserves explicit Cache-Control on non-HTML public assets like RSS or OG images', async () => {
		const res = await run({
			path: '/profile/alice/publication/blog/rss.xml',
			responseHeaders: {
				'content-type': 'application/rss+xml; charset=utf-8',
				'cache-control': 'public, max-age=300'
			}
		});
		expect(res.headers.get('cache-control')).toBe('public, max-age=300');
		expect(res.headers.get('vary')).toBeNull();
	});
});
