import { error } from '@sveltejs/kit';
import type { Did } from '@atcute/lexicons';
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
import { PAGE_SIZE, SETTINGS } from '../site.js';
import { getIndexed, listIndexed, queryIndex } from './contrail/records.js';
import { readable } from './external.js';

export type Actor = { did: Did; handle: string; pds: string };
export type Profile = { did: Did; handle: string; displayName?: string; avatar?: string };

const TTL = 5 * 60 * 1000;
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
	let doc;
	try {
		doc = await loadMiniDoc(key);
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

export async function loadProfile(actor: Actor): Promise<Profile> {
	const profile = await loadBskyProfile(actor.did).catch(() => undefined);
	return {
		did: actor.did,
		handle: actor.handle,
		...(profile?.displayName ? { displayName: profile.displayName } : {}),
		...(profile?.avatar ? { avatar: profile.avatar } : {})
	};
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

export type IndexedPublication = Publication & { count: number };

/** Including external publications. Counts come from Contrail's reverse relation. */
export async function listAllPublications(actor: Actor): Promise<IndexedPublication[]> {
	return (await listIndexed(actor.did, PUBLICATION, 5)).flatMap((record) => {
		const publication = parseAnyPublication(actor.did, record.rkey, record.value);
		return publication ? [{ ...publication, count: record.counts?.document ?? 0 }] : [];
	});
}

export async function getAnyPublication(
	actor: Actor,
	rkey: string
): Promise<IndexedPublication | null> {
	const record = await getIndexed(actor.did, PUBLICATION, rkey);
	const publication = parseAnyPublication(actor.did, rkey, record?.value);
	return publication ? { ...publication, count: record?.counts?.document ?? 0 } : null;
}

/** A post in a list. `readable`: made elsewhere, in a format this site can show. */
export function publicationPost(
	actor: Pick<Actor, 'did'>,
	publication: Publication,
	rkey: string,
	value: unknown
): Post | null {
	if (publication.url) {
		const post = parseExternalDocument(rkey, value, publication);
		return post && readable(value) ? { ...post, readable: true } : post;
	}
	const article = parseArticle(actor.did, rkey, value);
	return article ? articleSummary(article) : null;
}

export type Post = ArticleSummary & { readable?: boolean };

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
