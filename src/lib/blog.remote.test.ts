import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ event: {} as Record<string, unknown> }));
vi.mock('$app/server', () => {
	// The handler itself, marked as the framework expects of a remote module's exports.
	// Validation is the framework's.
	const remote = (type: string) => (_schema: unknown, handler: object) =>
		Object.assign(handler, { __: { type } });
	return {
		command: remote('command'),
		query: remote('query'),
		getRequestEvent: () => state.event
	};
});
vi.mock('./atproto/index.js', () => ({ getAuth: () => ({ api: { can: async () => true } }) }));
vi.mock('./server/contrail/runtime.js', () => ({ notify: vi.fn() }));
vi.mock('./server/repo.js', () => ({
	loadActor: vi.fn(),
	getSource: vi.fn(),
	getSourceRecord: vi.fn(),
	getRecord: vi.fn(),
	getAnyPublication: vi.fn()
}));
vi.mock('./server/thumb.js', () => ({
	chooseThumb: async () => undefined,
	thumbSources: () => []
}));
vi.mock('./server/own.js', () => ({ postGone: vi.fn() }));
vi.mock('./server/tiles.js', () => ({ tileCard: vi.fn() }));
vi.mock('./server/publication.js', () => ({ inlineFor: vi.fn(), listed: vi.fn() }));
vi.mock('./server/refs.js', () => ({ recordRefs: vi.fn(), verifiedRefs: vi.fn() }));

import { announceArticle, linkBlueskyPost, postToBluesky } from './blog.remote.js';
import { postGone } from './server/own.js';
import { recordRefs, verifiedRefs } from './server/refs.js';
import {
	getAnyPublication,
	getRecord,
	getSource,
	getSourceRecord,
	loadActor
} from './server/repo.js';

const did = 'did:plc:alice';
const actor = { did, handle: 'alice.test', pds: 'https://pds.test' };
const address = `https://atmo.blog/profile/${did}/publication/blog/article/post`;
const post = (rkey: string) => `at://${did}/app.bsky.feed.post/${rkey}`;
const cid = 'bafyreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';
const refs = [
	{ $type: 'com.atproto.repo.strongRef', uri: `at://${did}/site.standard.document/post`, cid },
	{ $type: 'com.atproto.repo.strongRef', uri: `at://${did}/site.standard.publication/blog`, cid }
] as Awaited<ReturnType<typeof recordRefs>>;
const publication = {
	$type: 'site.standard.publication',
	name: 'Blog',
	url: `https://atmo.blog/profile/${did}/publication/blog`
};
const document = (extra: Record<string, unknown> = {}) => ({
	$type: 'site.standard.document',
	site: `at://${did}/site.standard.publication/blog`,
	path: '/article/post',
	title: 'Hello',
	description: 'About it',
	publishedAt: '2026-12-01T00:00:00.000Z',
	content: { $type: 'blog.atmo.content.markdown', text: 'Hi' },
	...extra
});

type Call = { nsid: string; input: { record: Record<string, unknown>; swapRecord?: string } };
let calls: Call[];
/** What each `putRecord` answers, in turn; saved when there is none left. */
let puts: ('saved' | 'changed' | 'failed')[];
/** The document as the account has it, per read. The last stays. */
let versions: { value: Record<string, unknown>; cid: string }[];

const written = (nsid: string) => calls.filter((call) => call.nsid === nsid);
const said = { text: 'New post', facets: [] };

beforeEach(() => {
	vi.clearAllMocks();
	calls = [];
	puts = [];
	versions = [{ value: document(), cid: 'v1' }];
	state.event = {
		fetch: vi.fn(),
		locals: {
			did,
			client: {
				post: vi.fn(async (nsid: string, { input }: { input: Call['input'] }) => {
					calls.push({ nsid, input });
					if (nsid === 'com.atproto.repo.createRecord')
						return { ok: true, status: 200, data: { uri: post('3knew'), cid } };
					const outcome = puts.shift() ?? 'saved';
					if (outcome === 'saved') return { ok: true, status: 200, data: { uri: 'at://x' } };
					return {
						ok: false,
						status: outcome === 'changed' ? 400 : 500,
						data: { error: outcome === 'changed' ? 'InvalidSwap' : 'Internal' }
					};
				})
			}
		}
	};
	vi.mocked(loadActor).mockResolvedValue(actor as never);
	vi.mocked(getSource).mockImplementation(async (_actor, collection) =>
		collection === 'site.standard.document'
			? versions.length > 1
				? versions.shift()
				: versions[0]
			: { value: { text: 'An older post' }, cid }
	);
	vi.mocked(getSourceRecord).mockResolvedValue(publication);
	vi.mocked(recordRefs).mockResolvedValue(refs);
	vi.mocked(verifiedRefs).mockResolvedValue(undefined);
	vi.mocked(postGone).mockResolvedValue(false);
});

describe('announcing a post', () => {
	it('posts a card at the post’s one address, with the records behind it', async () => {
		expect(await announceArticle({ rkey: 'post', ...said })).toEqual({ uri: post('3knew') });
		expect(recordRefs).toHaveBeenCalledWith(actor, expect.anything(), address);
		const [created] = written('com.atproto.repo.createRecord');
		expect(created.input.record.embed).toEqual({
			$type: 'app.bsky.embed.external',
			external: { uri: address, title: 'Hello', description: 'About it', associatedRefs: refs }
		});
		const [saved] = written('com.atproto.repo.putRecord');
		expect(saved.input.record.bskyPostRef).toEqual({ uri: post('3knew'), cid });
		expect(saved.input.swapRecord).toBe('v1');
	});

	it('posts a plain card when the records do not back the address', async () => {
		vi.mocked(recordRefs).mockResolvedValue(undefined);
		await announceArticle({ rkey: 'post', ...said });
		const embed = written('com.atproto.repo.createRecord')[0].input.record.embed as {
			external: Record<string, unknown>;
		};
		expect(embed.external).not.toHaveProperty('associatedRefs');
	});

	it('refuses a second announcement while the first is there', async () => {
		versions = [{ value: document({ bskyPostRef: { uri: post('3kold'), cid } }), cid: 'v1' }];
		await expect(announceArticle({ rkey: 'post', ...said })).rejects.toMatchObject({
			status: 409
		});
		expect(calls).toEqual([]);
	});

	// The document still names the deleted announcement when the first write fails.
	it('replaces a deleted announcement even when the first write is refused', async () => {
		vi.mocked(postGone).mockResolvedValue(true);
		const old = { bskyPostRef: { uri: post('3kold'), cid } };
		versions = [
			{ value: document(old), cid: 'v1' },
			{ value: document({ ...old, title: 'Edited meanwhile' }), cid: 'v2' }
		];
		puts = ['changed'];
		expect(await announceArticle({ rkey: 'post', ...said })).toEqual({ uri: post('3knew') });
		const saves = written('com.atproto.repo.putRecord');
		expect(saves).toHaveLength(2);
		expect(saves[1].input.swapRecord).toBe('v2');
		expect(saves[1].input.record).toMatchObject({
			title: 'Edited meanwhile',
			bskyPostRef: { uri: post('3knew'), cid }
		});
	});

	it('leaves a post that was linked in the meantime', async () => {
		versions = [
			{ value: document(), cid: 'v1' },
			{ value: document({ bskyPostRef: { uri: post('3klinked'), cid } }), cid: 'v2' }
		];
		puts = ['changed'];
		expect(await announceArticle({ rkey: 'post', ...said })).toEqual({ uri: post('3klinked') });
		expect(written('com.atproto.repo.putRecord')).toHaveLength(1);
	});

	it('says so when the post was made but could not be connected', async () => {
		puts = ['failed', 'failed', 'failed'];
		await expect(announceArticle({ rkey: 'post', ...said })).rejects.toMatchObject({
			status: 502
		});
		expect(written('com.atproto.repo.createRecord')).toHaveLength(1);
	});
});

describe('sharing a post', () => {
	const share = { ...said, article: { did, rkey: 'post' } };

	it('posts a post written here with its records', async () => {
		vi.mocked(getRecord).mockResolvedValue(document());
		vi.mocked(getAnyPublication).mockResolvedValue({ rkey: 'blog', name: 'Blog', count: 1 });
		await postToBluesky(share);
		expect(written('com.atproto.repo.createRecord')[0].input.record.embed).toEqual({
			$type: 'app.bsky.embed.external',
			external: { uri: address, title: 'Hello', description: 'About it', associatedRefs: refs }
		});
		expect(verifiedRefs).not.toHaveBeenCalled();
		// Sharing never touches the document.
		expect(written('com.atproto.repo.putRecord')).toEqual([]);
	});

	it('posts one made elsewhere at its own address, with refs only if Bluesky verifies them', async () => {
		vi.mocked(getRecord).mockResolvedValue(document({ path: '/hello', content: { $type: 'x' } }));
		vi.mocked(getAnyPublication).mockResolvedValue({
			rkey: 'blog',
			name: 'Blog',
			url: 'https://example.com',
			count: 1
		});
		await postToBluesky(share);
		const plain = written('com.atproto.repo.createRecord')[0].input.record.embed as {
			external: Record<string, unknown>;
		};
		expect(plain.external.uri).toBe('https://example.com/hello');
		expect(plain.external).not.toHaveProperty('associatedRefs');
		expect(recordRefs).not.toHaveBeenCalled();

		vi.mocked(verifiedRefs).mockResolvedValue(refs);
		await postToBluesky(share);
		expect(verifiedRefs).toHaveBeenLastCalledWith(
			actor,
			expect.anything(),
			'https://example.com/hello'
		);
		const verified = written('com.atproto.repo.createRecord')[1].input.record.embed as {
			external: Record<string, unknown>;
		};
		expect(verified.external.associatedRefs).toEqual(refs);
	});
});

describe('linking an existing Bluesky post', () => {
	const link = `https://bsky.app/profile/alice.test/post/3kmine`;

	it('notes the author’s own post in the document, keeping everything else', async () => {
		versions = [{ value: document({ tags: ['a'] }), cid: 'v1' }];
		expect(await linkBlueskyPost({ rkey: 'post', post: link })).toEqual({ uri: post('3kmine') });
		const [saved] = written('com.atproto.repo.putRecord');
		expect(saved.input.swapRecord).toBe('v1');
		expect(saved.input.record).toEqual(
			document({ tags: ['a'], bskyPostRef: { uri: post('3kmine'), cid } })
		);
		// The Bluesky post itself is never written.
		expect(written('com.atproto.repo.createRecord')).toEqual([]);
	});

	it('removes only the note', async () => {
		versions = [{ value: document({ bskyPostRef: { uri: post('3kold'), cid } }), cid: 'v1' }];
		expect(await linkBlueskyPost({ rkey: 'post' })).toEqual({ uri: undefined });
		expect(calls).toHaveLength(1);
		expect(calls[0].nsid).toBe('com.atproto.repo.putRecord');
		expect(calls[0].input.record).toEqual(document());
	});

	it('writes onto the document as it is by then', async () => {
		versions = [
			{ value: document(), cid: 'v1' },
			{ value: document({ title: 'Edited meanwhile' }), cid: 'v2' }
		];
		puts = ['changed'];
		await linkBlueskyPost({ rkey: 'post', post: link });
		const saves = written('com.atproto.repo.putRecord');
		expect(saves[1].input.swapRecord).toBe('v2');
		expect(saves[1].input.record.title).toBe('Edited meanwhile');
	});

	it.each([
		[
			'what is not a post link',
			'hello',
			400,
			'This is not a link to a Bluesky post. Paste its link.'
		],
		[
			'somebody else’s post',
			'at://did:plc:bob/app.bsky.feed.post/3kpost',
			400,
			'This is not your post. Only your own can be linked.'
		]
	])('refuses %s without writing', async (_name, input, status, message) => {
		await expect(linkBlueskyPost({ rkey: 'post', post: input })).rejects.toMatchObject({
			status,
			body: { message }
		});
		expect(calls).toEqual([]);
	});

	it('refuses a post that does not exist, and a document that is not a post written here', async () => {
		vi.mocked(getSource).mockResolvedValueOnce(undefined);
		await expect(linkBlueskyPost({ rkey: 'post', post: link })).rejects.toMatchObject({
			status: 404,
			body: { message: 'This post could not be found.' }
		});
		versions = [{ value: document({ content: { $type: 'pub.leaflet.content' } }), cid: 'v1' }];
		await expect(linkBlueskyPost({ rkey: 'post', post: link })).rejects.toMatchObject({
			status: 404,
			body: { message: 'Post not found' }
		});
		expect(calls).toEqual([]);
	});
});
