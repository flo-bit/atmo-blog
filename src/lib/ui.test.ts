import { beforeEach, describe, expect, it, vi } from 'vitest';

const { page, open } = vi.hoisted(() => ({
	page: { data: { canPost: false, viewer: null as { did: string } | null } },
	open: vi.fn()
}));
vi.mock('$app/state', () => ({ page }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

import { announce, canComment, comment, composer, postUrl, share } from './ui.svelte.js';

const did = 'did:plc:abc';
const cover = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';
const post = {
	rkey: '3kdoc',
	publication: '3kblog',
	title: 'A post & its title',
	description: 'About it',
	cover
};
const announcement = {
	title: post.title,
	bskyPost: 'at://did:plc:abc/app.bsky.feed.post/3kannouncement',
	bskyPostCid: 'bafyreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy'
};
const card = {
	did,
	rkey: post.rkey,
	title: post.title,
	description: 'About it',
	url: `https://atmo.blog/profile/${did}/publication/3kblog/article/${post.rkey}`,
	// The post's link preview, which is what the posted card gets.
	image: `/profile/${did}/publication/3kblog/article/${post.rkey}/og.png`
};

beforeEach(() => {
	vi.stubGlobal('window', { open });
	open.mockClear();
	page.data.canPost = false;
	page.data.viewer = null;
	Object.assign(composer, { open: false, kind: 'share', article: undefined, reply: undefined });
});

describe('sharing', () => {
	it('opens a new composer with the post as a card for viewers who allowed posting', () => {
		page.data.canPost = true;
		// Sharing immediately after commenting must not reply to the previous post.
		composer.reply = {
			uri: announcement.bskyPost,
			cid: announcement.bskyPostCid,
			name: '',
			text: ''
		};
		const session = composer.session;
		share(did, post);
		expect(composer).toMatchObject({ open: true, kind: 'share', article: card, reply: undefined });
		expect(composer.session).toBe(session + 1);
		expect(open).not.toHaveBeenCalled();
	});

	it.each([false, true])(
		'uses Bluesky’s composer without posting permission (signed in: %s)',
		(signedIn) => {
			page.data.viewer = signedIn ? { did } : null;
			share(did, post);
			const url = new URL(open.mock.calls[0][0]);
			expect(url.origin + url.pathname).toBe('https://bsky.app/intent/compose');
			expect(url.searchParams.get('text')).toBe(card.url);
			expect(open).toHaveBeenCalledWith(url.href, '_blank', 'noopener,noreferrer');
			expect(composer.open).toBe(false);
		}
	);

	it('shares an external post’s original URL rather than an unreadable local article', () => {
		const external = {
			rkey: post.rkey,
			publication: '3kblog',
			title: post.title,
			url: 'https://example.com/blog/hello?part=1&lang=en'
		};
		expect(postUrl(did, external)).toBe(external.url);
		share(did, external);
		expect(new URL(open.mock.calls[0][0]).searchParams.get('text')).toBe(external.url);
		page.data.canPost = true;
		share(did, external);
		expect(composer.article).toMatchObject({ url: external.url, description: '' });
		expect(composer.article).not.toHaveProperty('image');
		// Made elsewhere it has no preview here; its cover is the card's image.
		share(did, { ...external, cover });
		expect(composer.article?.image).toBe(
			`https://cdn.bsky.app/img/feed_thumbnail/plain/${did}/${cover}@webp`
		);
	});
});

describe('commenting', () => {
	it('opens a reply to the announcement for viewers who allowed posting', () => {
		page.data.canPost = true;
		composer.article = card;
		expect(canComment(announcement)).toBe(true);
		comment(announcement, 'Alice');
		expect(composer).toMatchObject({
			open: true,
			kind: 'reply',
			article: undefined,
			reply: {
				uri: announcement.bskyPost,
				cid: announcement.bskyPostCid,
				name: 'Alice',
				text: post.title
			}
		});
		expect(open).not.toHaveBeenCalled();
	});

	it.each([false, true])(
		'opens the original Bluesky post without posting permission (signed in: %s)',
		(signedIn) => {
			page.data.viewer = signedIn ? { did } : null;
			expect(canComment(announcement)).toBe(false);
			comment(announcement, 'Alice');
			expect(open).toHaveBeenCalledWith(
				'https://bsky.app/profile/did:plc:abc/post/3kannouncement',
				'_blank',
				'noopener,noreferrer'
			);
			expect(composer.open).toBe(false);
		}
	);

	it('does nothing without an announcement', () => {
		page.data.canPost = true;
		comment({ title: post.title }, 'Alice');
		expect(open).not.toHaveBeenCalled();
		expect(composer.open).toBe(false);
	});

	it('opens Bluesky instead of sending a reply without a valid CID', () => {
		page.data.canPost = true;
		const unreferenced = { title: post.title, bskyPost: announcement.bskyPost };
		expect(canComment(unreferenced)).toBe(false);
		comment(unreferenced, 'Alice');
		expect(open).toHaveBeenCalledOnce();
		expect(composer.open).toBe(false);
	});
});

describe('announcing', () => {
	it('opens for the author whether or not posting is allowed yet', () => {
		announce(did, post);
		expect(composer).toMatchObject({ open: true, kind: 'announce', article: card });
		expect(open).not.toHaveBeenCalled();
	});
});
