import {
	DOCUMENT_COLLECTION as DOCUMENT,
	PUBLICATION_COLLECTION as PUBLICATION,
	documentUri,
	publicationUri
} from '@atmo-dev/kit/articles-data';
import { getSource, type Actor } from './repo.js';

/** As Bluesky's own composer writes them into a link card (`associatedRefs`). */
export type StrongRef = { $type: 'com.atproto.repo.strongRef'; uri: string; cid: string };

const ref = (uri: string, cid: string): StrongRef => ({
	$type: 'com.atproto.repo.strongRef',
	uri,
	cid
});

const field = (value: unknown, name: string) => {
	const found = (value as Record<string, unknown> | null | undefined)?.[name];
	return typeof found === 'string' ? found : undefined;
};

/** A publication's address without slashes at its end, as Bluesky joins it with a path. */
const base = (url: string) => url.replace(/\/+$/, '');

/**
 * The records behind a post written here, for the link card of `url`: the document and its
 * publication as the author's account has them now. Bluesky shows its article card only when
 * the card's address is the publication's `url` followed by the document's `path`, so the refs
 * are left out when these records say anything else: the card is then an ordinary link.
 */
export async function recordRefs(
	author: Actor,
	post: { publication: string; rkey: string },
	url: string,
	{ source = getSource } = {}
): Promise<StrongRef[] | undefined> {
	try {
		const [document, publication] = await Promise.all([
			source(author, DOCUMENT, post.rkey),
			source(author, PUBLICATION, post.publication)
		]);
		if (!document?.cid || !publication?.cid) return undefined;
		const address = field(publication.value, 'url');
		const path = field(document.value, 'path');
		if (!address || !path || `${base(address)}${path}` !== url) return undefined;
		return [
			ref(documentUri(author.did, post.rkey), document.cid),
			ref(publicationUri(author.did, post.publication), publication.cid)
		];
	} catch (cause) {
		console.error('[refs] records unavailable; posting a plain link card', cause);
		return undefined;
	}
}

const APPVIEW = 'https://public.api.bsky.app';

/**
 * The same for a post made elsewhere, whose address is its own site's: Bluesky is asked, as its
 * composer does, and answers with refs only when it finds that the records back the address.
 * Anything else, a failure included, leaves them out.
 */
export async function verifiedRefs(
	author: Pick<Actor, 'did'>,
	post: { publication: string; rkey: string },
	url: string,
	fetch: typeof globalThis.fetch = globalThis.fetch
): Promise<StrongRef[] | undefined> {
	try {
		const query = new URL('/xrpc/app.bsky.embed.getEmbedExternalView', APPVIEW);
		query.searchParams.set('url', url);
		query.searchParams.append('uris', documentUri(author.did, post.rkey));
		query.searchParams.append('uris', publicationUri(author.did, post.publication));
		const response = await fetch(query, { signal: AbortSignal.timeout(5_000) });
		if (!response.ok) {
			await response.body?.cancel();
			return undefined;
		}
		const refs = ((await response.json()) as { associatedRefs?: unknown }).associatedRefs;
		if (!Array.isArray(refs)) return undefined;
		const found = refs.flatMap((item) => {
			const uri = field(item, 'uri');
			const cid = field(item, 'cid');
			return uri?.startsWith(`at://${author.did}/site.standard.`) && cid ? [ref(uri, cid)] : [];
		});
		return found.length ? found : undefined;
	} catch (cause) {
		console.error('[refs] verification unavailable; posting a plain link card', cause);
		return undefined;
	}
}
