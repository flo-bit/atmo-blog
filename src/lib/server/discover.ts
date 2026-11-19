import { PUBLICATION_COLLECTION, parseAnyPublication } from '@atmo-dev/kit/articles-data';
import { getServingSourcePosition } from '@atmo-dev/contrail';
import { discoverSource } from '../contrail.config.js';
import { queryIndex } from './contrail/records.js';
import { index } from './contrail/runtime.js';
import { inlineFor, listed } from './publication.js';
import { loadActor, publicationPost } from './repo.js';

const site = (value: unknown) => (value as { site?: string } | null)?.site;

export async function recentPosts(
	viewer: Parameters<typeof inlineFor>[1],
	cursor?: string,
	limit = 24
) {
	const { db, contrail } = await index();
	// A partial export may have documents but no publications yet.
	if (!(await getServingSourcePosition(db))) return { posts: [], indexing: true };
	const source = await discoverSource(db, new URLSearchParams(), contrail.config);
	const page = await queryIndex('document', { limit, cursor, source });
	const uris = [...new Set(page.records.flatMap(({ value }) => site(value) ?? []))];
	if (!uris.length) return { posts: [], cursor: page.cursor, indexing: false };
	const publications = (
		await queryIndex(PUBLICATION_COLLECTION, {
			limit: uris.length,
			source: { conditions: [`r.uri IN (${uris.map(() => '?').join(', ')})`], params: uris }
		})
	).records;
	const byUri = new Map(
		publications.map(({ uri, did, rkey, value }) => [uri, parseAnyPublication(did, rkey, value)])
	);
	// Snapshot exports do not carry identities. Resolve the small page of candidate authors
	// and skip unresolved / bridged accounts rather than assuming an unknown DID is eligible.
	const actors = new Map(
		[...new Set(page.records.map(({ did }) => did))].map((did) => [
			did,
			loadActor(did).catch(() => undefined)
		])
	);
	const policy = new Map<string, Promise<boolean>>();
	const posts = await Promise.all(
		page.records.map(async ({ uri, did, rkey, value }) => {
			const publication = byUri.get(site(value) ?? '');
			if (!publication) return null;
			const actor = await actors.get(did);
			if (!actor) return null;
			const post = publicationPost(actor, publication, rkey, value);
			if (!post) return null;
			if (post.readable && !policy.has(did)) policy.set(did, inlineFor(actor, viewer));
			return {
				uri,
				did,
				handle: actor.handle,
				publication: publication.name,
				post: listed([post], post.readable ? ((await policy.get(did)) ?? false) : false)[0]
			};
		})
	);
	return { posts: posts.filter((post) => post !== null), cursor: page.cursor, indexing: false };
}
