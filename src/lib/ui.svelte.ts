import { goto } from '$app/navigation';
import { page } from '$app/state';
import { articlePath, type ArticleSummary } from '@atmo-dev/kit/articles-data';
import { socialPostUrl } from '@atmo-dev/kit/social';
import { SITE_URL, imageUrl } from './site.js';

export const ui = $state({ login: false, createPublication: false });

/** Start a post, after signing in and creating a publication where those are missing. */
export function newPost(publication?: string) {
	if (!page.data.viewer) ui.login = true;
	else if (!page.data.publications?.length) ui.createPublication = true;
	else void goto(`/write/new${publication ? `?publication=${publication}` : ''}`);
}

type Shared = Pick<ArticleSummary, 'rkey' | 'url' | 'title' | 'description' | 'cover'>;

/** A Bluesky post being written about a blog post, or as a comment on one. */
export const composer = $state<{
	open: boolean;
	/**
	 * `announce` is the author's own post about a new blog post: it is noted in the blog post,
	 * and its replies become the comments.
	 */
	kind: 'share' | 'reply' | 'announce';
	/** Counts the times it was opened: each starts a new post. */
	session: number;
	/** The blog post shown as a link card. */
	article?: {
		did: string;
		rkey: string;
		title: string;
		description: string;
		url: string;
		image?: string;
	};
	/** The Bluesky post to reply to, and whose blog post that is. */
	reply?: { uri: string; cid: string; name: string; text: string };
	/** Counts the posts made, so that open comment threads can load again. */
	posted: number;
}>({ open: false, kind: 'share', session: 0, posted: 0 });

/** Where a post is read: on its own site when it was made elsewhere. */
export const postUrl = (did: string, post: Pick<ArticleSummary, 'rkey' | 'url'>) =>
	post.url ?? `${SITE_URL}${articlePath(did, post.rkey)}`;

const card = (did: string, post: Shared) => ({
	did,
	rkey: post.rkey,
	title: post.title,
	description: post.description ?? '',
	url: postUrl(did, post),
	...(post.cover ? { image: imageUrl(did, post.cover, 'thumbnail') } : {})
});

function write(next: Pick<typeof composer, 'kind' | 'article' | 'reply'>) {
	Object.assign(composer, { article: undefined, reply: undefined }, next, {
		open: true,
		session: composer.session + 1
	});
}

/**
 * Share a blog post on Bluesky: written here when the viewer allowed posting, otherwise in
 * Bluesky's own composer.
 */
export function share(did: string, post: Shared) {
	if (page.data.canPost) return write({ kind: 'share', article: card(did, post) });
	// Only the link: Bluesky shows it as a card, and the words are the viewer's.
	window.open(
		`https://bsky.app/intent/compose?text=${encodeURIComponent(postUrl(did, post))}`,
		'_blank',
		'noopener,noreferrer'
	);
}

/** Whether a comment on this post can be written here, rather than on Bluesky. */
export const canComment = (post: Pick<ArticleSummary, 'bskyPost' | 'bskyPostCid'>) =>
	!!page.data.canPost && !!post.bskyPost && !!post.bskyPostCid;

/** Comment on a blog post: a reply to its Bluesky post, written here or on Bluesky. */
export function comment(
	post: Pick<ArticleSummary, 'bskyPost' | 'bskyPostCid' | 'title'>,
	author: string
) {
	if (!post.bskyPost) return;
	if (canComment(post))
		return write({
			kind: 'reply',
			reply: { uri: post.bskyPost, cid: post.bskyPostCid!, name: author, text: post.title }
		});
	const url = socialPostUrl(post.bskyPost);
	if (url) window.open(url, '_blank', 'noopener,noreferrer');
}

/** The author's own post about their blog post. Asks for permission to post where missing. */
export function announce(did: string, post: Shared) {
	write({ kind: 'announce', article: card(did, post) });
}
