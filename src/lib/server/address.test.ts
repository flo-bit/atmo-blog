import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./contrail/records.js', () => ({ getIndexed: vi.fn() }));
vi.mock('./repo.js', () => ({ loadActor: vi.fn() }));

import { getIndexed } from './contrail/records.js';
import { formerAddress, onlyAt } from './address.js';
import { loadActor } from './repo.js';

const did = 'did:plc:alice';
const path = `/profile/${did}/publication/blog/article/post`;
const at = (address: string) => new URL(`https://atmo.blog${address}`);
const thrown = (run: () => unknown) => {
	try {
		run();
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

describe('one address per post', () => {
	it('lets the address its records give through', () => {
		expect(thrown(() => onlyAt(at(path), path))).toBeUndefined();
		expect(thrown(() => onlyAt(at(`${path}?share=1`), path))).toBeUndefined();
	});

	// A client that encodes the colon would be redirected in a circle.
	it('serves the same address with the colon encoded, rather than redirect to itself', () => {
		const encoded = '/profile/did%3Aplc%3Aalice/publication/blog/article/post';
		expect(thrown(() => onlyAt(at(encoded), path))).toBeUndefined();
	});

	it.each([
		['a handle', '/profile/alice.test/publication/blog/article/post'],
		['another publication', `/profile/${did}/publication/other/article/post`]
	])('sends %s to it for good, with the query', (_name, asked) => {
		expect(thrown(() => onlyAt(at(`${asked}?share=1`), path))).toMatchObject({
			status: 308,
			location: `${path}?share=1`
		});
	});
});

describe('the former short address', () => {
	it.each(['alice.test', did])('leads to the post below its publication (%s)', async (actor) => {
		expect(await formerAddress({ actor, rkey: 'post' }, at('/x'))).toBe(path);
		expect(loadActor).toHaveBeenCalledWith(actor);
		expect(getIndexed).toHaveBeenCalledWith(did, 'site.standard.document', 'post');
	});

	it('keeps what was below it, and the query', async () => {
		const params = { actor: 'alice.test', rkey: 'post' };
		expect(await formerAddress(params, at('/x'), '/edit')).toBe(`${path}/edit`);
		expect(await formerAddress(params, at('/x?v=2'), '/og.png')).toBe(`${path}/og.png?v=2`);
	});

	it('can mark the arrival, beside what was asked', async () => {
		const params = { actor: 'alice.test', rkey: 'post' };
		expect(await formerAddress(params, at('/x'), '', { mark: true })).toBe(`${path}?moved=1`);
		expect(await formerAddress(params, at('/x?share=1'), '', { mark: true })).toBe(
			`${path}?share=1&moved=1`
		);
	});

	it('is not found when the post is gone, or names no publication of its author', async () => {
		vi.mocked(getIndexed).mockResolvedValueOnce(undefined as never);
		await expect(formerAddress({ actor: did, rkey: 'post' }, at('/x'))).rejects.toMatchObject({
			status: 404
		});
		vi.mocked(getIndexed).mockResolvedValueOnce({
			value: { site: 'at://did:plc:bob/site.standard.publication/blog' }
		} as never);
		await expect(formerAddress({ actor: did, rkey: 'post' }, at('/x'))).rejects.toMatchObject({
			status: 404
		});
	});
});
