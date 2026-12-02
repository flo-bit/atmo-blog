import { blueskyPostToPostData, hasModerationLabel, type PostData } from '@atmo-dev/kit/social';

/** Levels of replies loaded, as Kit's `PostComments` does. */
export const DEPTH = 6;

/**
 * A thread's replies as comments. A reply that carries a moderation label is left out, with the
 * replies beneath it: comments are shown without the reader's moderation preferences.
 */
export function threadToComments(replies: unknown[], level = 1): PostData[] {
	return (replies as Array<{ $type?: string; post?: unknown; replies?: unknown[] }>)
		.filter(
			(r) =>
				r.$type === 'app.bsky.feed.defs#threadViewPost' && r.post && !hasModerationLabel(r.post)
		)
		.map((r) => {
			const post = blueskyPostToPostData(r.post as Parameters<typeof blueskyPostToPostData>[0]);
			// Below the requested depth nothing was loaded; the comment links to the rest instead.
			if (level < DEPTH) post.replies = threadToComments(r.replies ?? [], level + 1);
			return post;
		});
}

/** Whether a comment with this URI is anywhere in the thread. */
export function contains(comments: PostData[], uri: string): boolean {
	return comments.some((c) => c.uri === uri || contains(c.replies ?? [], uri));
}

/**
 * The thread with the viewer's own new comments that it does not show yet, first. Once the
 * AppView has one, its own version, in its own place, is shown instead.
 */
export function withPending(comments: PostData[], pending: PostData[]) {
	const waiting = pending.filter((post) => !contains(comments, post.uri));
	return { comments: [...waiting, ...comments], waiting: waiting.length };
}

/** Waits before each check for comments the AppView hasn't indexed yet, about a minute in all. */
export const RETRY_MS = [1000, 2000, 3000, 5000, 8000, 13000, 21000];

/** A comment the viewer just posted, as the AppView will show it. */
export function pendingComment(
	viewer: { did: string; handle: string; displayName?: string; avatar?: string },
	post: { uri: string; cid: string; createdAt: string; text: string; facets?: unknown[] }
): PostData {
	return {
		...blueskyPostToPostData({
			uri: post.uri,
			cid: post.cid,
			author: viewer,
			record: {
				text: post.text,
				...(post.facets?.length ? { facets: post.facets as never } : {}),
				createdAt: post.createdAt
			}
		} as Parameters<typeof blueskyPostToPostData>[0]),
		replyCount: 0,
		repostCount: 0,
		likeCount: 0,
		replies: []
	};
}

/** Whether the AppView answered that the thread's post does not exist (deleted). */
export async function threadGone(response: Response): Promise<boolean> {
	if (response.status !== 400 && response.status !== 404) return false;
	try {
		const body = (await response.clone().json()) as { error?: unknown };
		return body.error === 'NotFound';
	} catch {
		return false;
	}
}
