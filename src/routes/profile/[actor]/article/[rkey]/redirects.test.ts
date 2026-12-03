import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/contrail/records.js', () => ({ getIndexed: vi.fn() }));
vi.mock('#lib/server/repo.js', () => ({ loadActor: vi.fn() }));

import { getIndexed } from '#lib/server/contrail/records.js';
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
	it('redirects the page for good, keeping the query', async () => {
		expect(await outcome(() => page(event('', '?share=1')))).toMatchObject({
			status: 308,
			location: `${target}?share=1`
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
