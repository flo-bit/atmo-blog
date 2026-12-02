import { afterEach, describe, expect, it, vi } from 'vitest';
import { ownCopy, postGone } from './own.js';
import type { Actor } from './repo.js';

vi.mock('./contrail/runtime.js', () => ({ notify: vi.fn() }));

const actor: Actor = { did: 'did:plc:alice', handle: 'alice.test', pds: 'https://pds.test' };
const uri = 'at://did:plc:alice/site.standard.document/3kdoc';
const indexed = {
	uri,
	did: actor.did,
	rkey: '3kdoc',
	cid: 'bafyold',
	value: { title: 'Old', bskyPostRef: { uri: 'at://x', cid: 'y' } },
	counts: { recommend: 2 }
};

afterEach(() => vi.restoreAllMocks());

describe('the author’s own copy of a post', () => {
	it('is the account’s version when the index is behind, and the index is told', async () => {
		const update = vi.fn(async () => {});
		const source = vi.fn(async () => ({ cid: 'bafynew', value: { title: 'New' } }));
		const copy = await ownCopy(actor, '3kdoc', indexed, true, { source, update });
		expect(copy).toEqual({ ...indexed, cid: 'bafynew', value: { title: 'New' } });
		expect(update).toHaveBeenCalledWith(uri);
	});

	it('is the index’s when it is current, for anyone else, or when the account does not answer', async () => {
		const update = vi.fn(async () => {});
		const same = vi.fn(async () => ({ cid: 'bafyold', value: {} }));
		expect(await ownCopy(actor, '3kdoc', indexed, true, { source: same, update })).toBe(indexed);
		const never = vi.fn();
		expect(await ownCopy(actor, '3kdoc', indexed, false, { source: never, update })).toBe(indexed);
		expect(never).not.toHaveBeenCalled();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const failing = vi.fn(async () => {
			throw new Error('502');
		});
		expect(await ownCopy(actor, '3kdoc', indexed, true, { source: failing, update })).toBe(indexed);
		expect(update).not.toHaveBeenCalled();
	});
});

describe('postGone', () => {
	const post = 'at://did:plc:alice/app.bsky.feed.post/3kpost';
	const actorOf = vi.fn(async () => actor);

	it('is true only when the account says the post does not exist', async () => {
		expect(await postGone(post, { actorOf, source: async () => undefined })).toBe(true);
		expect(await postGone(post, { actorOf, source: async () => ({ value: {}, cid: 'c' }) })).toBe(
			false
		);
	});

	it('is false when that can’t be told, or for something that isn’t a post', async () => {
		const failing = async () => {
			throw new Error('unreachable');
		};
		expect(await postGone(post, { actorOf, source: failing })).toBe(false);
		expect(await postGone(uri, { actorOf, source: async () => undefined })).toBe(false);
	});
});
