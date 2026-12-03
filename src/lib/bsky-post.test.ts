import { describe, expect, it } from 'vitest';
import { parsePostLink } from './bsky-post.js';

describe('a pasted Bluesky post', () => {
	it.each([
		['https://bsky.app/profile/alice.test/post/3kpost', 'alice.test'],
		['  https://bsky.app/profile/alice.test/post/3kpost/  ', 'alice.test'],
		['https://bsky.app/profile/did:plc:alice/post/3kpost?ref=x', 'did:plc:alice'],
		['https://bsky.app/profile/did%3Aplc%3Aalice/post/3kpost', 'did:plc:alice'],
		['https://deer.social/profile/alice.test/post/3kpost', 'alice.test'],
		['at://did:plc:alice/app.bsky.feed.post/3kpost', 'did:plc:alice'],
		['at://alice.test/app.bsky.feed.post/3kpost', 'alice.test']
	])('reads %s', (input, actor) => {
		expect(parsePostLink(input)).toEqual({ actor, rkey: '3kpost' });
	});

	it.each([
		'',
		'3kpost',
		'https://bsky.app/profile/alice.test',
		'https://bsky.app/profile/alice.test/feed/3kpost',
		'http://bsky.app/profile/alice.test/post/3kpost',
		'https://bsky.app/profile/not a handle/post/3kpost',
		'at://did:plc:alice/site.standard.document/3kpost',
		'at://did:plc:alice/app.bsky.feed.post/3kpost/extra',
		'javascript:alert(1)'
	])('refuses %j', (input) => {
		expect(parsePostLink(input)).toBeNull();
	});
});
