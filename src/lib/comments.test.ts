import { describe, expect, it } from 'vitest';
import { contains, pendingComment, threadGone, threadToComments, withPending } from './comments.js';

const viewer = { did: 'did:plc:viewer', handle: 'viewer.test', displayName: 'Viewer' };
const uri = 'at://did:plc:viewer/app.bsky.feed.post/3new';
const mine = pendingComment(viewer, {
	uri,
	cid: 'bafyreinew',
	createdAt: '2026-12-02T12:00:00.000Z',
	text: 'Nice post',
	facets: []
});
const view = (postUri: string, replies: unknown[] = [], labels: unknown[] = []) => ({
	$type: 'app.bsky.feed.defs#threadViewPost',
	post: {
		uri: postUri,
		author: { did: 'did:plc:other', handle: 'other.test' },
		record: { text: postUri, createdAt: '2026-12-01T00:00:00.000Z' },
		labels
	},
	replies
});

describe('a new comment', () => {
	it('is shown as the viewer’s, with its text and no counts', () => {
		expect(mine).toMatchObject({
			uri,
			author: { did: viewer.did, handle: viewer.handle, name: 'Viewer' },
			text: 'Nice post',
			createdAt: '2026-12-02T12:00:00.000Z',
			likeCount: 0,
			replies: []
		});
		expect(mine.href).toBe('https://bsky.app/profile/did:plc:viewer/post/3new');
	});

	it('comes first while the AppView does not have it', () => {
		const thread = threadToComments([view('at://a/app.bsky.feed.post/1')]);
		const shown = withPending(thread, [mine]);
		expect(shown.waiting).toBe(1);
		expect(shown.comments.map((c) => c.uri)).toEqual([uri, 'at://a/app.bsky.feed.post/1']);
	});

	it('gives way to the AppView’s version once it is in the thread, at any depth', () => {
		const thread = threadToComments([view('at://a/app.bsky.feed.post/1', [view(uri)])]);
		expect(contains(thread, uri)).toBe(true);
		const shown = withPending(thread, [mine]);
		expect(shown.waiting).toBe(0);
		expect(shown.comments).toEqual(thread);
	});
});

describe('threadToComments', () => {
	it('leaves out labeled replies with the replies beneath them', () => {
		const thread = threadToComments([
			view('at://a/app.bsky.feed.post/1', [], [{ val: 'porn', src: 'did:plc:mod' }]),
			view('at://a/app.bsky.feed.post/2', [view('at://a/app.bsky.feed.post/3')]),
			{ $type: 'app.bsky.feed.defs#notFoundPost' }
		]);
		expect(thread.map((c) => c.uri)).toEqual(['at://a/app.bsky.feed.post/2']);
		expect(thread[0].replies?.map((c) => c.uri)).toEqual(['at://a/app.bsky.feed.post/3']);
	});
});

describe('threadGone', () => {
	const json = (status: number, body: unknown) =>
		new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

	it('tells a deleted post from other failures', async () => {
		expect(await threadGone(json(400, { error: 'NotFound', message: 'Post not found' }))).toBe(
			true
		);
		expect(await threadGone(json(400, { error: 'InvalidRequest' }))).toBe(false);
		expect(await threadGone(json(502, { error: 'NotFound' }))).toBe(false);
		expect(await threadGone(new Response('nope', { status: 400 }))).toBe(false);
		expect(await threadGone(json(200, { thread: {} }))).toBe(false);
	});
});
