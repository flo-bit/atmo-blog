import { describe, expect, it } from 'vitest';
import { documentPath, publicationUrl } from '@atmo-dev/kit/articles-data';
import { SITE_URL, postPath } from './site.js';

describe('a post’s address', () => {
	const did = 'did:plc:257wekqxg4hyapkq6k47igmp';
	const post = { publication: '3n3pl56j4vsn4', rkey: '3n3pmtbdswkjf' };

	it('is below its publication, with the DID', () => {
		expect(postPath(did, post)).toBe(
			'/profile/did:plc:257wekqxg4hyapkq6k47igmp/publication/3n3pl56j4vsn4/article/3n3pmtbdswkjf'
		);
	});

	// What Bluesky compares, as strings, before it shows a link as an article.
	it('is the publication record’s url followed by the document record’s path', () => {
		expect(`${SITE_URL}${postPath(did, post)}`).toBe(
			`${publicationUrl(did, post.publication)}${documentPath(post.rkey)}`
		);
	});
});
