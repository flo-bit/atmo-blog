import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/contrail/records.js', () => ({ getIndexed: vi.fn() }));
vi.mock('#lib/server/repo.js', () => ({ loadActor: vi.fn() }));

import { getIndexed } from '#lib/server/contrail/records.js';
import { onlyAt } from '#lib/server/address.js';
import { loadActor } from '#lib/server/repo.js';
import { load as page } from './+page.server.js';
import { load as edit } from './edit/+page.server.js';
import { GET as image } from './og.png/+server.js';

const did = 'did:plc:alice';
const target = `/profile/${did}/publication/blog/article/post`;
const event = (below = '', search = '') =>
	({
		params: { actor: 'alice.test', rkey: 'post' },
		url: new URL(`https://atmo.blog/profile/alice.test/article/post${below}${search}`)
	}) as never;
const outcome = async (run: () => unknown) => {
	try {
		await run();
	} catch (cause) {
		return cause;
	}
};

beforeEach(() => {
	vi.mocked(loadActor).mockResolvedValue({ did, handle: 'alice.test', pds: 'https://pds.test' });
	vi.mocked(getIndexed).mockResolvedValue({
		value: { site: `at://${did}/site.standard.publication/blog` }
	} as never);
});

describe('the former address of a post', () => {
	it('redirects the page for good, keeping the query, to the marked address', async () => {
		expect(await outcome(() => page(event('', '?share=1')))).toMatchObject({
			status: 308,
			location: `${target}?share=1&moved=1`
		});
	});

	it('redirects the editor', async () => {
		expect(await outcome(() => edit(event('/edit')))).toMatchObject({
			status: 308,
			location: `${target}/edit`
		});
	});

	it('redirects the link preview image, which stored cards still name', async () => {
		expect(await outcome(() => image(event('/og.png')))).toMatchObject({
			status: 308,
			location: `${target}/og.png`
		});
	});

	it('is not found once the post is gone', async () => {
		vi.mocked(getIndexed).mockResolvedValue(undefined as never);
		for (const run of [() => page(event()), () => edit(event('/edit')), () => image(event())])
			expect(await outcome(run)).toMatchObject({ status: 404 });
	});
});

/**
 * A browser, as far as redirects go: it follows them, and keeps permanent ones. `kept` is what
 * it has from earlier visits. The server is this app: the former address's own handler, and
 * the check the post's page makes before it answers.
 */
async function visit(start: string, kept: Record<string, string> = {}) {
	const cache = new Map(Object.entries(kept));
	const short = /^\/profile\/([^/]+)\/article\/([^/]+)$/;
	const serve = async (address: string): Promise<string | undefined> => {
		const url = new URL(`https://atmo.blog${address}`);
		const former = short.exec(url.pathname);
		const answer = (await outcome(() =>
			former
				? page({ params: { actor: former[1], rkey: former[2] }, url } as never)
				: onlyAt(url, target)
		)) as { status?: number; location?: string } | undefined;
		if (answer && answer.status !== 308) throw answer;
		return answer?.location;
	};
	let address = start;
	for (let hop = 0; hop < 20; hop++) {
		// An answer it kept is used without asking.
		const next = cache.get(address) ?? (await serve(address));
		if (!next) return { address, hops: hop };
		cache.set(address, next);
		address = next;
	}
	throw new Error(`Too many redirects from ${start}`);
}

describe('a browser that kept the old redirect from the long address to the short one', () => {
	const short = `/profile/${did}/article/post`;
	const handleShort = '/profile/alice.test/article/post';
	// What production answered until this release, without an expiry.
	const kept = {
		[target]: short,
		'/profile/alice.test/publication/blog/article/post': handleShort
	};

	it.each([
		['the post’s address', target],
		['an old short link', short],
		['an old short link with the handle', handleShort],
		['the address with the handle', '/profile/alice.test/publication/blog/article/post']
	])('arrives at the post from %s, without going round in a circle', async (_name, start) => {
		const { address } = await visit(start, kept);
		// The page takes the mark away once it is shown.
		expect(address).toBe(`${target}?moved=1`);
	});

	it('arrives again on a second visit, with what it has kept since', async () => {
		const first = await visit(target, kept);
		const again = await visit(target, { ...kept, [short]: first.address });
		expect(again.address).toBe(`${target}?moved=1`);
	});
});

describe('a client that keeps nothing (a crawler, a first visit)', () => {
	it('is served the post’s address at once, and reaches it from the old one in one step', async () => {
		expect(await visit(target)).toEqual({ address: target, hops: 0 });
		expect(await visit('/profile/alice.test/article/post')).toEqual({
			address: `${target}?moved=1`,
			hops: 1
		});
		expect(await visit('/profile/alice.test/publication/blog/article/post')).toEqual({
			address: target,
			hops: 1
		});
	});
});
