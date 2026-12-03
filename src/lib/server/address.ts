import { error, redirect } from '@sveltejs/kit';
import { DOCUMENT_COLLECTION as DOCUMENT, documentPublication } from '@atmo-dev/kit/articles-data';
import { MOVED, postPath } from '../site.js';
import { getIndexed } from './contrail/records.js';
import { loadActor } from './repo.js';

/**
 * A post has one address (`postPath`). A request for it under another one (a handle instead of
 * the DID, another publication) is sent there, query included, so that what is in the address
 * bar is the string its records give.
 *
 * The same address percent-encoded (`did%3Aplc%3A…`) is served as it is: a client that encodes
 * the colon would encode it in the redirect's target too, and never arrive. The page still
 * names the exact string as its canonical address.
 */
export function onlyAt(url: Pick<URL, 'pathname' | 'search'>, path: string): void {
	let asked = url.pathname;
	try {
		asked = decodeURIComponent(asked);
	} catch {
		// A stray `%`: not this address.
	}
	if (asked !== path) redirect(308, `${path}${url.search}`);
}

/**
 * Where the former short address of a post (`/profile/{actor}/article/{rkey}`, and what was
 * below it) is now. Links to it are in Bluesky posts, link previews and search results. 404
 * when the post is gone: without it nothing says which publication it was in.
 */
export async function formerAddress(
	params: { actor: string; rkey: string },
	url: Pick<URL, 'search'>,
	below = '',
	/** For the page itself: see `MOVED`. Nothing below it ever redirected the other way. */
	{ mark = false } = {}
): Promise<string> {
	const actor = await loadActor(params.actor);
	const record = (await getIndexed(actor.did, DOCUMENT, params.rkey))?.value;
	const publication = documentPublication(actor.did, record);
	if (!publication) error(404, 'Not found');
	const query = new URLSearchParams(url.search);
	if (mark) query.set(MOVED, '1');
	const search = query.size ? `?${query}` : '';
	return `${postPath(actor.did, { publication, rkey: params.rkey })}${below}${search}`;
}
