import { describe, expect, it, vi } from 'vitest';

vi.mock('./repo.js', () => ({ getSource: vi.fn(), loadActor: vi.fn() }));

import { LinkPostError, ownPost } from './link-post.js';
import type { Actor } from './repo.js';

const alice: Actor = { did: 'did:plc:alice', handle: 'alice.test', pds: 'https://pds.test' };
const uri = 'at://did:plc:alice/app.bsky.feed.post/3kpost';
const found = async () => ({ value: { text: 'Hi' }, cid: 'bafypost' });
const reason = (run: Promise<unknown>) =>
	run.then(
		() => 'linked',
		(cause) => (cause instanceof LinkPostError ? cause.reason : cause)
	);

describe('linking an existing Bluesky post', () => {
	it.each([
		'https://bsky.app/profile/alice.test/post/3kpost',
		'https://bsky.app/profile/Alice.Test/post/3kpost',
		'https://bsky.app/profile/did:plc:alice/post/3kpost',
		uri
	])('takes the author’s own post, with its current CID (%s)', async (input) => {
		const actorOf = vi.fn();
		const source = vi.fn(found);
		expect(await ownPost(input, alice, { actorOf, source })).toEqual({ uri, cid: 'bafypost' });
		// Read from the author's own account, never from where the link points.
		expect(source).toHaveBeenCalledWith(alice, 'app.bsky.feed.post', '3kpost');
		expect(actorOf).not.toHaveBeenCalled();
	});

	it('takes it under another handle of the same account', async () => {
		const actorOf = vi.fn(async () => alice);
		const input = 'https://bsky.app/profile/old.alice.test/post/3kpost';
		expect(await ownPost(input, alice, { actorOf, source: found })).toEqual({
			uri,
			cid: 'bafypost'
		});
	});

	it('refuses what is not a post link, without asking anyone', async () => {
		const source = vi.fn(found);
		for (const input of ['', 'hello', 'https://bsky.app/profile/alice.test', 'https://x.test/a'])
			expect(await reason(ownPost(input, alice, { source }))).toBe('not-a-post');
		expect(source).not.toHaveBeenCalled();
	});

	it('refuses somebody else’s post, by handle or by DID, without reading it', async () => {
		const source = vi.fn(found);
		const actorOf = vi.fn(async () => ({ ...alice, did: 'did:plc:bob' as never }));
		for (const input of [
			'https://bsky.app/profile/bob.test/post/3kpost',
			'at://did:plc:bob/app.bsky.feed.post/3kpost'
		])
			expect(await reason(ownPost(input, alice, { actorOf, source }))).toBe('not-yours');
		expect(source).not.toHaveBeenCalled();
	});

	it('says so when the post, or the account, does not exist', async () => {
		expect(await reason(ownPost(uri, alice, { source: async () => undefined }))).toBe('not-found');
		expect(await reason(ownPost(uri, alice, { source: async () => ({ value: {} }) }))).toBe(
			'not-found'
		);
		const actorOf = vi.fn(async () => {
			throw new Error('no such account');
		});
		const input = 'https://bsky.app/profile/nobody.test/post/3kpost';
		expect(await reason(ownPost(input, alice, { actorOf, source: found }))).toBe('not-found');
	});

	it('refuses a reply: comments hang below the start of a thread', async () => {
		const source = async () => ({
			value: { text: 'Hi', reply: { root: {}, parent: {} } },
			cid: 'c'
		});
		expect(await reason(ownPost(uri, alice, { source }))).toBe('reply');
	});

	it('passes on an account server that does not answer', async () => {
		const down = new Error('502');
		const source = async () => {
			throw down;
		};
		expect(await reason(ownPost(uri, alice, { source }))).toBe(down);
	});
});
