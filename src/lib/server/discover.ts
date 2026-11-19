import { PUBLICATION_COLLECTION, parseAnyPublication } from '@atmo-dev/kit/articles-data';
import { getServingSourcePosition } from '@atmo-dev/contrail';
import { hotUris } from './contrail/hot.js';
import { queryIndex } from './contrail/records.js';
import { index } from './contrail/runtime.js';
import { inlineFor, listed } from './publication.js';
import { loadActor, publicationPost } from './repo.js';

const site = (value: unknown) => (value as { site?: string } | null)?.site;

const PAGE = 24;

export async function hotPosts(viewer: Parameters<typeof inlineFor>[1], page = 1, limit = PAGE) {
	const { db, contrail } = await index();
	// A partial export may have documents but no publications yet.
	if (!(await getServingSourcePosition(db))) return { posts: [], indexing: true };
	const ranked = await hotUris(db, contrail.config, Date.now() * 1000);
	const start = (page - 1) * limit;
	const order = ranked.slice(start, start + limit);
	const next = ranked.length > start + limit ? page + 1 : undefined;
	if (!order.length) return { posts: [], indexing: false };
	const found = (
		await queryIndex('document', {
			limit: order.length,
			source: { conditions: [`r.uri IN (${order.map(() => '?').join(', ')})`], params: order }
		})
	).records;
	const records = order.flatMap((uri) => found.find((record) => record.uri === uri) ?? []);
	const uris = [...new Set(records.flatMap(({ value }) => site(value) ?? []))];
	if (!uris.length) return { posts: [], next, indexing: false };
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
		[...new Set(records.map(({ did }) => did))].map((did) => [
			did,
			loadActor(did).catch(() => undefined)
		])
	);
	const policy = new Map<string, Promise<boolean>>();
	const posts = await Promise.all(
		records.map(async ({ uri, did, rkey, value }) => {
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
	return { posts: posts.filter((post) => post !== null), next, indexing: false };
}
