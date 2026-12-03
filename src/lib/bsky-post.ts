/** What a pasted reference to a Bluesky post names: an account (handle or DID) and a record key. */
export type PostLink = { actor: string; rkey: string };

const ACTOR = /^(did:[a-z]+:[A-Za-z0-9._:%-]+|[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+)$/;
const POST_RKEY = /^[A-Za-z0-9._~-]{1,512}$/;

/**
 * Reads a Bluesky post's web address (`https://bsky.app/profile/{actor}/post/{rkey}`, on
 * bsky.app or another client with the same paths) or its at-URI. Syntax only; null for anything
 * else.
 */
export function parsePostLink(input: string): PostLink | null {
	const text = input.trim();
	let actor: string | undefined;
	let rkey: string | undefined;
	const at = /^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/?#]+)$/.exec(text);
	if (at) [, actor, rkey] = at;
	else {
		let url: URL;
		try {
			url = new URL(text);
		} catch {
			return null;
		}
		if (url.protocol !== 'https:') return null;
		const match = /^\/profile\/([^/]+)\/post\/([^/]+)\/?$/.exec(url.pathname);
		if (!match) return null;
		try {
			actor = decodeURIComponent(match[1]);
		} catch {
			return null;
		}
		rkey = match[2];
	}
	actor = actor.replace(/^@/, '');
	return ACTOR.test(actor) && POST_RKEY.test(rkey) ? { actor, rkey } : null;
}
