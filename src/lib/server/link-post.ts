import { parsePostLink } from '../bsky-post.js';
import { getSource, loadActor, type Actor } from './repo.js';

export const POST = 'app.bsky.feed.post';

/** Why a pasted post cannot be linked. The message is shown to the author. */
export class LinkPostError extends Error {
	constructor(
		readonly reason: 'not-a-post' | 'not-yours' | 'not-found' | 'reply',
		message: string
	) {
		super(message);
	}
}

/**
 * The author's own Bluesky post a pasted link or at-URI names, as their account has it now.
 * Only their own: its replies become the comments of their blog post, and `bskyPostRef` says
 * which post is theirs about it. Somebody else's thread is not theirs to attach.
 */
export async function ownPost(
	input: string,
	viewer: Actor,
	{ actorOf = loadActor, source = getSource } = {}
): Promise<{ uri: string; cid: string }> {
	const link = parsePostLink(input);
	if (!link)
		throw new LinkPostError('not-a-post', 'This is not a link to a Bluesky post. Paste its link.');
	let did: string | undefined;
	if (link.actor.startsWith('did:')) did = link.actor;
	else if (link.actor.toLowerCase() === viewer.handle.toLowerCase()) did = viewer.did;
	else {
		try {
			did = (await actorOf(link.actor)).did;
		} catch {
			// An account that cannot be found is not the author's either.
			throw new LinkPostError('not-found', 'This post could not be found.');
		}
	}
	if (did !== viewer.did)
		throw new LinkPostError('not-yours', 'This is not your post. Only your own can be linked.');
	const post = await source(viewer, POST, link.rkey);
	if (!post?.cid) throw new LinkPostError('not-found', 'This post could not be found.');
	// Comments are the replies below the start of a thread, and are written as replies to it.
	if ((post.value as { reply?: unknown } | null)?.reply)
		throw new LinkPostError('reply', 'Link a post, not a reply.');
	return { uri: `at://${viewer.did}/${POST}/${link.rkey}`, cid: post.cid };
}
