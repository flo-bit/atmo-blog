import { error } from '@sveltejs/kit';
import type { Did } from '@atcute/lexicons';
import { getDialect, type Database } from '@atmo-dev/contrail';
import { loadMiniDoc } from '@svelte-atproto/oauth/helper';
import { loadBskyProfile } from '@svelte-atproto/oauth/bsky';
import {
	DOCUMENT_COLLECTION as DOCUMENT,
	PUBLICATION_COLLECTION as PUBLICATION,
	articleSummary,
	isRecordKey,
	parseAnyPublication,
	parseArticle,
	parseExternalDocument,
	parsePublication,
	rkeyOf,
	type Article,
	type ArticleSummary,
	type Publication
} from '@atmo-dev/kit/articles-data';

import { parseInline, type Inline } from '../inline.js';
import { extractAccountLabels, extractSelfLabels } from '../moderation.js';
import { PAGE_SIZE, RECOMMEND, SETTINGS } from '../site.js';
import { getIndexed, listIndexed, queryIndex } from './contrail/records.js';
import { index } from './contrail/runtime.js';
import { cachedRead } from './edge-cache.js';
import { readable } from './external.js';

export type Actor = { did: Did; handle: string; pds: string };
export type Profile = {
	did: Did;
	handle: string;
	displayName?: string;
	avatar?: string;
	labels?: string[];
};

const TTL = 5 * 60 * 1000;
const EDGE_TTL_SECONDS = 5 * 60;
/** Bridged accounts aren't blog authors here, regardless of their document format. */
export const isBridgy = (handle: string, pds: string) =>
	pds === 'https://atproto.brid.gy' || /(?:^|\.)brid\.gy$/i.test(handle);

const actors = new Map<string, { actor: Actor; at: number }>();

/** A handle or DID as an account and where its records are kept; 404 when there is none. */
export async function loadActor(identifier: string): Promise<Actor> {
	let decoded: string;
	try {
		decoded = decodeURIComponent(identifier);
	} catch {
		// A stray `%`.
		error(404, 'Not found');
	}
	const key = decoded.replace(/^@/, '').toLowerCase();
	if (!/^(did:[a-z]+:[a-z0-9._:%-]+|[a-z0-9-]+(\.[a-z0-9-]+)+)$/.test(key)) error(404, 'Not found');
	const cached = actors.get(key);
	if (cached && Date.now() - cached.at < TTL) return cached.actor;
	let doc: { did: Did; handle: string; pds: string } | null;
	try {
		doc = await cachedRead(`actor/${key}`, EDGE_TTL_SECONDS, async () => {
			const loaded = await loadMiniDoc(key);
			return loaded ? { did: loaded.did, handle: loaded.handle, pds: loaded.pds } : null;
		});
	} catch {
		error(502, 'Could not look up this account');
	}
	let pds: URL | undefined;
	try {
		pds = doc ? new URL(doc.pds) : undefined;
	} catch {
		// Treated as no account.
	}
	if (!doc || pds?.protocol !== 'https:') error(404, 'Not found');
	if (isBridgy(doc.handle, pds.origin)) error(404, 'Not found');
	const actor = { did: doc.did, handle: doc.handle, pds: pds.origin };
	if (actors.size > 1000) actors.clear();
	actors.set(key, { actor, at: Date.now() });
	return actor;
}

const BSKY_APPVIEW = 'https://public.api.bsky.app';

async function fetchProfileStrict(actor: Actor): Promise<Profile> {
	const url = new URL('/xrpc/app.bsky.actor.getProfile', BSKY_APPVIEW);
	url.searchParams.set('actor', actor.did);
	const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
	// 400/404 means the account genuinely has no Bluesky profile; anything else is transient.
	if (response.status === 400 || response.status === 404) {
		return { did: actor.did, handle: actor.handle };
	}
	if (!response.ok) throw new Error(`Profile lookup failed (${response.status})`);
	const data = (await response.json()) as {
		displayName?: unknown;
		avatar?: unknown;
		labels?: unknown;
	};
	const labels = extractAccountLabels(data.labels);
	return {
		did: actor.did,
		handle: actor.handle,
		...(typeof data.displayName === 'string' && data.displayName
			? { displayName: data.displayName }
			: {}),
		...(typeof data.avatar === 'string' && data.avatar ? { avatar: data.avatar } : {}),
		...(labels.length ? { labels } : {})
	};
}

export async function loadProfile(
	actor: Actor,
	options: { strict?: boolean } = {}
): Promise<Profile> {
	if (options.strict) {
		return cachedRead(`profile/${actor.did}`, EDGE_TTL_SECONDS, () => fetchProfileStrict(actor));
	}
	const profile = await cachedRead(`profile/${actor.did}`, EDGE_TTL_SECONDS, async () => {
		const loaded = await loadBskyProfile(actor.did).catch(() => undefined);
		if (!loaded) return null;
		const labels = extractAccountLabels(loaded.labels);
		return {
			did: actor.did,
			handle: actor.handle,
			...(loaded.displayName ? { displayName: loaded.displayName } : {}),
			...(loaded.avatar ? { avatar: loaded.avatar } : {}),
			...(labels.length ? { labels } : {})
		} satisfies Profile;
	}).catch(() => null);
	return profile ?? { did: actor.did, handle: actor.handle };
}

type Listed = { uri: string; value: unknown };

async function xrpc(actor: Actor, method: string, params: Record<string, string>) {
	const url = new URL(`/xrpc/${method}`, actor.pds);
	for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
	let response: Response;
	try {
		response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
	} catch {
		error(502, 'Could not reach this account');
	}
	if (response.status === 400 || response.status === 404) return undefined;
	if (!response.ok) error(502, 'Could not reach this account');
	return (await response.json()) as Record<string, unknown>;
}

/** Every record of a collection. Fails rather than stop early: for deciding what to delete. */
export async function listEveryRecord(actor: Actor, collection: string): Promise<Listed[]> {
	const records: Listed[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < 1000; page++) {
		const data = await xrpc(actor, 'com.atproto.repo.listRecords', {
			repo: actor.did,
			collection,
			limit: '100',
			...(cursor ? { cursor } : {})
		});
		if (!data) error(502, 'Could not reach this account');
		const batch = Array.isArray(data.records) ? (data.records as Listed[]) : [];
		records.push(...batch);
		cursor = typeof data.cursor === 'string' ? data.cursor : undefined;
		if (!cursor || !batch.length) return records;
	}
	error(502, 'Too many records to read');
}

/** Indexed relationships, keyed by subject. */
export async function listLinks(
	actor: Pick<Actor, 'did'>,
	collection: string,
	field: string,
	subject?: string
): Promise<Map<string, string[]>> {
	return linksBySubject(
		await listIndexed(actor.did, collection, 5, subject ? { [field]: subject } : undefined),
		field
	);
}

function linksBySubject(records: Listed[], field: string) {
	const links = new Map<string, string[]>();
	for (const record of records) {
		const subject = (record.value as Record<string, unknown> | null)?.[field];
		if (typeof subject !== 'string') continue;
		const keys = links.get(subject) ?? [];
		keys.push(rkeyOf(record.uri));
		links.set(subject, keys);
	}
	return links;
}

export async function getRecord(actor: Actor, collection: string, rkey: string): Promise<unknown> {
	return (await getIndexed(actor.did, collection, rkey))?.value;
}

/** A record as its account has it now, with the CID that names this version of it. */
export async function getSource(
	actor: Actor,
	collection: string,
	rkey: string
): Promise<{ value: unknown; cid?: string } | undefined> {
	if (!isRecordKey(rkey)) return undefined;
	const data = await xrpc(actor, 'com.atproto.repo.getRecord', {
		repo: actor.did,
		collection,
		rkey
	});
	return data
		? { value: data.value, cid: typeof data.cid === 'string' ? data.cid : undefined }
		: undefined;
}

export async function getSourceRecord(
	actor: Actor,
	collection: string,
	rkey: string
): Promise<unknown> {
	return (await getSource(actor, collection, rkey))?.value;
}

export async function listPublications(actor: Actor): Promise<Publication[]> {
	return (await listIndexed(actor.did, PUBLICATION, 5)).flatMap(
		(record) => parsePublication(actor.did, rkeyOf(record.uri), record.value) ?? []
	);
}

export async function getPublication(actor: Actor, rkey: string): Promise<Publication | null> {
	return parsePublication(actor.did, rkey, await getRecord(actor, PUBLICATION, rkey));
}

export type IndexedPublication = Publication & { count: number; labels?: string[] };

/** Including external publications. Counts come from Contrail's reverse relation. */
export async function listAllPublications(actor: Actor): Promise<IndexedPublication[]> {
	return (await listIndexed(actor.did, PUBLICATION, 5)).flatMap((record) => {
		const publication = parseAnyPublication(actor.did, record.rkey, record.value);
		if (!publication) return [];
		const labels = extractSelfLabels(record.value);
		return [
			{
				...publication,
				count: record.counts?.document ?? 0,
				...(labels.length ? { labels } : {})
			}
		];
	});
}

export async function getAnyPublication(
	actor: Actor,
	rkey: string
): Promise<IndexedPublication | null> {
	const record = await getIndexed(actor.did, PUBLICATION, rkey);
	const publication = parseAnyPublication(actor.did, rkey, record?.value);
	if (!publication) return null;
	const labels = extractSelfLabels(record?.value);
	return {
		...publication,
		count: record?.counts?.document ?? 0,
		...(labels.length ? { labels } : {})
	};
}

/** A post in a list. `readable`: made elsewhere, in a format this site can show. */
export function publicationPost(
	actor: Pick<Actor, 'did'>,
	publication: Publication,
	rkey: string,
	value: unknown
): Post | null {
	const labels = extractSelfLabels(value);
	const extra = labels.length ? { labels } : {};
	if (publication.url) {
		const post = parseExternalDocument(rkey, value, publication);
		if (!post) return null;
		return readable(value) ? { ...post, readable: true, ...extra } : { ...post, ...extra };
	}
	const article = parseArticle(actor.did, rkey, value);
	return article ? { ...articleSummary(article), ...extra } : null;
}

export type Post = ArticleSummary & { readable?: boolean; labels?: string[] };

/** One newest-first page from the publication's indexed document relation. */
export async function publicationPosts(actor: Actor, publication: Publication, cursor?: string) {
	const { records, cursor: next } = await queryIndex(DOCUMENT, {
		did: actor.did,
		filters: { site: `at://${actor.did}/${PUBLICATION}/${publication.rkey}` },
		cursor,
		limit: PAGE_SIZE
	});
	return {
		posts: records.flatMap(
			(record) => publicationPost(actor, publication, record.rkey, record.value) ?? []
		),
		cursor: next
	};
}

/** Newest first by publication date. */
export async function listArticles(actor: Actor): Promise<Article[]> {
	return (await listIndexed(actor.did, DOCUMENT))
		.flatMap((record) => parseArticle(actor.did, rkeyOf(record.uri), record.value) ?? [])
		.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export async function getArticle(actor: Actor, rkey: string): Promise<Article | null> {
	return parseArticle(actor.did, rkey, await getRecord(actor, DOCUMENT, rkey));
}

/** An unavailable index is not permission to render somebody's external work. */
export async function loadInline(actor: Pick<Actor, 'did'>): Promise<Inline> {
	const record = await getIndexed(actor.did, SETTINGS, 'self');
	return parseInline((record?.value as { inline?: unknown } | undefined)?.inline);
}

/** Batched `blog.atmo.settings` lookup across multiple authors in one index query. */
export async function listInlineSettings(dids: readonly string[]): Promise<Map<string, Inline>> {
	const unique = [...new Set(dids)];
	const result = new Map<string, Inline>();
	if (!unique.length) return result;
	const uris = unique.map((did) => `at://${did}/${SETTINGS}/self`);
	const { records } = await queryIndex(SETTINGS, {
		limit: uris.length,
		source: { conditions: [`r.uri IN (${uris.map(() => '?').join(', ')})`], params: uris }
	});
	for (const record of records) {
		result.set(record.did, parseInline((record.value as { inline?: unknown } | undefined)?.inline));
	}
	for (const did of unique) {
		if (!result.has(did)) result.set(did, 'readers');
	}
	return result;
}

/** Which of `documentUris` (a single page of posts) `did` currently recommends, in one query. */
export async function listRecommendedForUris(
	did: string,
	documentUris: readonly string[]
): Promise<string[]> {
	const unique = [...new Set(documentUris)];
	if (!unique.length) return [];
	const { db } = await index();
	const docField = getDialect(db as unknown as Database).jsonExtract('r.record', 'document');
	const { records } = await queryIndex(RECOMMEND, {
		did,
		limit: Math.min(200, unique.length * 4),
		source: {
			conditions: [`${docField} IN (${unique.map(() => '?').join(', ')})`],
			params: unique
		}
	});
	const matched = new Set<string>();
	for (const record of records) {
		const doc = (record.value as { document?: unknown } | undefined)?.document;
		if (typeof doc === 'string') matched.add(doc);
	}
	return [...matched];
}
