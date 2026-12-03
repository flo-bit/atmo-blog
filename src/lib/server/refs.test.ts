import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./repo.js', () => ({ getSource: vi.fn() }));

import { recordRefs, verifiedRefs } from './refs.js';
import type { Actor } from './repo.js';

const alice: Actor = { did: 'did:plc:alice', handle: 'alice.test', pds: 'https://pds.test' };
const post = { publication: 'blog', rkey: 'post' };
const address = 'https://atmo.blog/profile/did:plc:alice/publication/blog/article/post';
const document = `at://${alice.did}/site.standard.document/post`;
const publication = `at://${alice.did}/site.standard.publication/blog`;
const strong = (uri: string, cid: string) => ({ $type: 'com.atproto.repo.strongRef', uri, cid });

const records = (overrides: { url?: string; path?: string; cids?: [string?, string?] } = {}) =>
	vi.fn(async (_actor: Actor, collection: string) =>
		collection === 'site.standard.document'
			? { value: { path: overrides.path ?? '/article/post' }, cid: (overrides.cids ?? ['d'])[0] }
			: {
					value: {
						url: overrides.url ?? 'https://atmo.blog/profile/did:plc:alice/publication/blog'
					},
					cid: overrides.cids ? overrides.cids[1] : 'p'
				}
	);

afterEach(() => vi.restoreAllMocks());

describe('the records behind a link card', () => {
	it('are the document and its publication, with the CIDs the account has now', async () => {
		const source = records({ cids: ['bafydoc', 'bafypub'] });
		expect(await recordRefs(alice, post, address, { source })).toEqual([
			strong(document, 'bafydoc'),
			strong(publication, 'bafypub')
		]);
		expect(source).toHaveBeenCalledWith(alice, 'site.standard.document', 'post');
		expect(source).toHaveBeenCalledWith(alice, 'site.standard.publication', 'blog');
	});

	// Bluesky compares the publication's url + the document's path with the card's address.
	it.each([
		['the former short address', 'https://atmo.blog/profile/did:plc:alice/article/post', {}],
		[
			'an address with the handle',
			'https://atmo.blog/profile/alice.test/publication/blog/article/post',
			{}
		],
		['a document with another path', address, { path: '/other' }],
		['a publication registered elsewhere', address, { url: 'https://example.com' }]
	])('are left out for %s', async (_name, url, overrides) => {
		expect(await recordRefs(alice, post, url, { source: records(overrides) })).toBeUndefined();
	});

	it('are left out when a record or its CID is missing, or the account does not answer', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(
			await recordRefs(alice, post, address, { source: records({ cids: ['d', undefined] }) })
		).toBeUndefined();
		expect(await recordRefs(alice, post, address, { source: async () => undefined })).toBe(
			undefined
		);
		const down = async () => {
			throw new Error('502');
		};
		expect(await recordRefs(alice, post, address, { source: down })).toBeUndefined();
	});
});

describe('the records behind a card for a post made elsewhere', () => {
	const url = 'https://example.com/hello';
	const answer = (body: unknown, status = 200) =>
		vi.fn(async (_input: RequestInfo | URL) => Response.json(body, { status }));

	it('are what Bluesky verified for that address', async () => {
		const fetch = answer({
			associatedRefs: [strong(document, 'bafydoc'), strong(publication, 'bafypub')],
			view: {}
		});
		expect(await verifiedRefs(alice, post, url, fetch)).toEqual([
			strong(document, 'bafydoc'),
			strong(publication, 'bafypub')
		]);
		const asked = new URL(String(fetch.mock.calls[0][0]));
		expect(asked.origin + asked.pathname).toBe(
			'https://public.api.bsky.app/xrpc/app.bsky.embed.getEmbedExternalView'
		);
		expect(asked.searchParams.get('url')).toBe(url);
		expect(asked.searchParams.getAll('uris')).toEqual([document, publication]);
	});

	it('are left out when Bluesky did not verify them', async () => {
		const unverified = answer({ unverifiedAssociatedRefs: [strong(document, 'bafydoc')] });
		expect(await verifiedRefs(alice, post, url, unverified)).toBeUndefined();
		expect(await verifiedRefs(alice, post, url, answer({}))).toBeUndefined();
	});

	it('are left out when they are another account’s, or the request fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const other = answer({
			associatedRefs: [strong('at://did:plc:bob/site.standard.document/post', 'bafydoc')]
		});
		expect(await verifiedRefs(alice, post, url, other)).toBeUndefined();
		expect(await verifiedRefs(alice, post, url, answer({}, 500))).toBeUndefined();
		const down = vi.fn(async () => {
			throw new Error('offline');
		});
		expect(await verifiedRefs(alice, post, url, down)).toBeUndefined();
	});
});
