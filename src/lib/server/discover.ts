import { PUBLICATION_COLLECTION, parseAnyPublication } from '@atmo-dev/kit/articles-data';
import { getServingSourcePosition } from '@atmo-dev/contrail';
import { showsInline, type ListedPost } from '../inline.js';
import { extractSelfLabels, shouldExcludeFromPublicFeeds } from '../moderation.js';
import { hotRanking } from './contrail/hot.js';
import { queryIndex } from './contrail/records.js';
import { index } from './contrail/runtime.js';
import { listed, readsHere } from './publication.js';
import { listInlineSettings, loadActor, publicationPost } from './repo.js';

const site = (value: unknown) => (value as { site?: string } | null)?.site;

const PAGE = 24;

export type DiscoverPost = {
	uri: string;
	did: string;
	handle: string;
	publication: string;
	post: ListedPost;
};

async function hydrateCandidates(
	order: string[],
	viewerReadsHere: boolean
): Promise<DiscoverPost[]> {
	if (!order.length) return [];
	const found = (
		await queryIndex('document', {
			limit: order.length,
			source: { conditions: [`r.uri IN (${order.map(() => '?').join(', ')})`], params: order }
		})
	).records;
	const records = order.flatMap((uri) => found.find((record) => record.uri === uri) ?? []);
	const uris = [...new Set(records.flatMap(({ value }) => site(value) ?? []))];
	if (!uris.length) return [];
	const publications = (
		await queryIndex(PUBLICATION_COLLECTION, {
			limit: uris.length,
			source: { conditions: [`r.uri IN (${uris.map(() => '?').join(', ')})`], params: uris }
		})
	).records;
	const byUri = new Map(
		publications.map(({ uri, did, rkey, value }) => {
			const publication = parseAnyPublication(did, rkey, value);
			return [
				uri,
				publication ? { publication, labels: extractSelfLabels(value) } : undefined
			] as const;
		})
	);
	// Snapshot exports do not carry identities. Resolve the small page of candidate authors
	// and skip unresolved / bridged accounts rather than assuming an unknown DID is eligible.
	const uniqueDids = [...new Set(records.map(({ did }) => did))];
	const actors = new Map(uniqueDids.map((did) => [did, loadActor(did).catch(() => undefined)]));

	// First pass: parse posts and drop missing/bridged/moderated records.
	const candidates: {
		uri: string;
		did: string;
		handle: string;
		publication: string;
		post: NonNullable<ReturnType<typeof publicationPost>>;
	}[] = [];
	for (const { uri, did, rkey, value } of records) {
		const entry = byUri.get(site(value) ?? '');
		if (!entry) continue;
		const recordLabels = extractSelfLabels(value);
		if (shouldExcludeFromPublicFeeds(recordLabels, entry.labels)) continue;
		const actor = await actors.get(did);
		if (!actor) continue;
		const post = publicationPost(actor, entry.publication, rkey, value);
		if (!post) continue;
		candidates.push({
			uri,
			did,
			handle: actor.handle,
			publication: entry.publication.name,
			post
		});
	}

	// Single batched settings query for all external readable authors on this slice.
	const readableDids = [
		...new Set(candidates.filter((item) => item.post.readable).map((item) => item.did))
	];
	const settings = readableDids.length ? await listInlineSettings(readableDids) : new Map();

	return candidates.map(({ uri, did, handle, publication, post }) => {
		const inline = !!post.readable && showsInline(settings.get(did) ?? 'readers', viewerReadsHere);
		return {
			uri,
			did,
			handle,
			publication,
			post: listed([post], inline)[0]
		};
	});
}

export async function hotPosts(viewer: Parameters<typeof readsHere>[0], page = 1, limit = PAGE) {
	const { db, contrail } = await index();
	// A partial export may have documents but no publications yet.
	if (!(await getServingSourcePosition(db))) return { posts: [], indexing: true };
	const ranked = await hotRanking(db, contrail.config);
	const viewerReadsHere = readsHere(viewer);
	const start = (page - 1) * limit;
	if (start >= ranked.length) return { posts: [], indexing: false };

	// Scan forward in bounded chunks so bridged, unresolved, or self-labeled posts in
	// `ranked` don't produce short or empty pages while valid candidates remain.
	const posts: DiscoverPost[] = [];
	const maxScan = Math.min(ranked.length, start + limit * 4);
	let cursor = start;
	while (posts.length < limit && cursor < maxScan) {
		const chunkSize = Math.min(Math.max(limit - posts.length, 12), maxScan - cursor);
		const batch = await hydrateCandidates(
			ranked.slice(cursor, cursor + chunkSize),
			viewerReadsHere
		);
		cursor += chunkSize;
		for (const item of batch) {
			posts.push(item);
			if (posts.length >= limit) break;
		}
	}
	const next = cursor < ranked.length ? page + 1 : undefined;
	return { posts, next, indexing: false };
}
