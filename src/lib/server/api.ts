import {
	activeHiddenSql,
	extractSelfLabels as contrailSelfLabels,
	nsidForShortName,
	recordsTableName,
	visibleRecordSql,
	type Database,
	type RecordRow,
	type RecordSource,
	type ResolvedContrailConfig
} from '@atmo-dev/contrail';
import { parseAnyPublication, PUBLICATION_COLLECTION } from '@atmo-dev/kit/articles-data';
import { discoverSource } from '../contrail.config.js';
import { extractSelfLabels, shouldExcludeFromPublicFeeds } from '../moderation.js';
import { storedRanking } from './contrail/hot.js';
import { isBridgy, loadActor, publicationPost } from './repo.js';

// The public read API: `blog.atmo.index.document.listDiscover` and `.listHot`. Both read the
// index, take only the parameters below, and leave out everything Discover leaves out. It lists
// posts; their text is read from the author's own server. The only network requests are the
// cached account lookups for authors the index has no identity for, at most `MAX_LOOKUPS` each.

export { API_METHODS, type ApiMethod } from './api-methods.js';
import type { ApiMethod } from './api-methods.js';

export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 25;
const MAX_CURSOR_LENGTH = 512;
const PROFILE = 'app.bsky.actor.profile';
/** Asks apps not to show the account to people who are not signed in. */
const NO_UNAUTHENTICATED = '!no-unauthenticated';

export class InvalidRequest extends Error {}

type Params = { limit: number; cursor?: string; hydratePublication: boolean; profiles: boolean };

const ALLOWED = new Set(['limit', 'cursor', 'hydratePublication', 'profiles']);

function bool(name: string, value: string | null) {
	if (value === null) return false;
	if (value === 'true') return true;
	if (value === 'false') return false;
	throw new InvalidRequest(`${name} must be true or false`);
}

/** Only known parameters, each at most once, each valid. */
export function parseParams(search: URLSearchParams): Params {
	for (const name of search.keys()) {
		if (!ALLOWED.has(name)) throw new InvalidRequest(`Unknown parameter: ${name}`);
		if (search.getAll(name).length > 1) throw new InvalidRequest(`Repeated parameter: ${name}`);
	}
	const rawLimit = search.get('limit');
	let limit = DEFAULT_LIMIT;
	if (rawLimit !== null) {
		if (!/^\d{1,3}$/.test(rawLimit)) throw new InvalidRequest('limit must be an integer');
		limit = Number(rawLimit);
		if (limit < 1 || limit > MAX_LIMIT)
			throw new InvalidRequest(`limit must be between 1 and ${MAX_LIMIT}`);
	}
	const cursor = search.get('cursor') ?? undefined;
	if (cursor !== undefined && (!cursor || cursor.length > MAX_CURSOR_LENGTH))
		throw new InvalidRequest('Invalid cursor');
	return {
		limit,
		cursor,
		hydratePublication: bool('hydratePublication', search.get('hydratePublication')),
		profiles: bool('profiles', search.get('profiles'))
	};
}

/** The same parameters in one order: what the response is cached under. */
export const cacheKey = (method: ApiMethod, params: Params) =>
	`${method}?limit=${params.limit}&cursor=${encodeURIComponent(params.cursor ?? '')}` +
	`&p=${params.hydratePublication ? 1 : 0}&a=${params.profiles ? 1 : 0}`;

/** Posts' times are never later than when they were seen; this allows for clocks. */
const FUTURE_SLACK_US = 5 * 60 * 1_000_000;
const oldest = new WeakMap<object, { at: number; us: number }>();

/** The time of the oldest indexed post: one index row, read at most hourly per isolate. */
async function oldestTimeUs(db: Database, nowMs: number) {
	const held = oldest.get(db);
	if (held && nowMs - held.at < 3_600_000) return held.us;
	const row = await db
		.prepare(`SELECT MIN(time_us) AS us FROM ${recordsTableName('document')}`)
		.first<{ us: number | null }>();
	const us = Number(row?.us ?? 0);
	oldest.set(db, { at: nowMs, us });
	return us;
}

/**
 * Contrail's time cursor: base64url JSON `{ t, u, k: 'time' }`, with `t` between the oldest
 * indexed post and now. Anything else is refused.
 */
async function checkTimeCursor(db: Database, cursor: string, nowMs = Date.now()) {
	if (!/^[A-Za-z0-9_-]+$/.test(cursor)) throw new InvalidRequest('Invalid cursor');
	let payload: { t?: unknown; u?: unknown; k?: unknown };
	try {
		const base64 = cursor.replaceAll('-', '+').replaceAll('_', '/');
		payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
	} catch {
		throw new InvalidRequest('Invalid cursor');
	}
	if (
		!payload ||
		payload.k !== 'time' ||
		!Number.isSafeInteger(payload.t) ||
		typeof payload.u !== 'string' ||
		!payload.u.startsWith('at://') ||
		payload.u.length > 300
	)
		throw new InvalidRequest('Invalid cursor');
	const t = payload.t as number;
	if (t > nowMs * 1000 + FUTURE_SLACK_US || t < (await oldestTimeUs(db, nowMs)))
		throw new InvalidRequest('Invalid cursor');
}

/** listHot's cursor: a position in the ranking. */
function hotOffset(cursor: string | undefined) {
	if (cursor === undefined) return 0;
	if (!/^\d{1,4}$/.test(cursor)) throw new InvalidRequest('Invalid cursor');
	return Number(cursor);
}

async function source(db: Database, config: ResolvedContrailConfig): Promise<RecordSource> {
	const discover = await discoverSource(db, new URLSearchParams(), config);
	return {
		conditions: [...(discover.conditions ?? [])],
		params: [...(discover.params ?? [])]
	};
}

type Formatted = {
	uri: string;
	cid: string | null;
	value: unknown;
	did: string;
	collection: string;
	rkey: string;
	time_us: number;
	selfLabels?: { val: string }[];
	[key: string]: unknown;
};

/** What a listing carries of a post: never its text, which is read from the author's server. */
const LISTED_FIELDS = [
	'$type',
	'site',
	'path',
	'title',
	'description',
	'publishedAt',
	'updatedAt',
	'tags',
	'coverImage',
	'bskyPostRef',
	'contributors',
	'labels'
] as const;
export const MAX_DESCRIPTION = 1000;

export function listedValue(value: unknown) {
	if (!value || typeof value !== 'object') return value;
	const record = value as Record<string, unknown>;
	const listed: Record<string, unknown> = {};
	for (const field of LISTED_FIELDS) if (field in record) listed[field] = record[field];
	if (typeof listed.description === 'string' && listed.description.length > MAX_DESCRIPTION) {
		// Whole code points, so that a pair is never split.
		listed.description = Array.from(listed.description).slice(0, MAX_DESCRIPTION).join('');
	}
	return listed;
}

/** As Contrail formats a record. */
function format(row: Omit<RecordRow, 'indexed_at'>, value: unknown): Formatted {
	const selfLabels = contrailSelfLabels(value);
	return {
		uri: row.uri,
		cid: row.cid,
		value,
		did: row.did,
		collection: row.collection,
		rkey: row.rkey,
		time_us: Number(row.time_us),
		...(selfLabels.length ? { selfLabels } : {})
	};
}

/**
 * Account lookups one request may make. Past it, the page ends before the first post whose
 * author is not known yet, with a cursor there; the lookups made are cached for the next one.
 */
export const MAX_LOOKUPS = 20;
type Budget = { lookups: number };

type Profile = {
	did: string;
	handle: string;
	labels: string[];
	entry?: Formatted;
	hidden: boolean;
};

const withoutTime = ({ time_us: _, ...entry }: Formatted) => entry;

const marks = (count: number) => Array.from({ length: count }, () => '?').join(', ');

/**
 * Each author's handle and indexed profile, in one query. An author the index has no handle
 * for is looked up as the pages do (`loadActor`, cached), and left out when that fails: bridged
 * accounts and accounts without an HTTPS PDS are refused there.
 */
async function loadProfiles(db: Database, dids: string[], budget: Budget) {
	const result = new Map<string, Profile>();
	const deferred = new Set<string>();
	if (!dids.length) return { result, deferred };
	const table = recordsTableName('profile');
	const { results } = await db
		.prepare(
			`WITH requested(did) AS (VALUES ${dids.map(() => '(?)').join(', ')})
			SELECT q.did, i.handle, i.pds, p.uri, p.rkey, p.cid, p.record, p.time_us,
				CASE WHEN NOT EXISTS (SELECT 1 FROM moderation_hidden mh WHERE mh.subject = q.did
					AND mh.cid = '' AND ${activeHiddenSql('mh')}) AND (p.uri IS NULL OR ${visibleRecordSql('p')})
				THEN 0 ELSE 1 END AS hidden
			FROM requested q
			LEFT JOIN identities i ON i.did = q.did
			LEFT JOIN ${table} p ON p.uri = 'at://' || q.did || '/${PROFILE}/self'`
		)
		.bind(...dids)
		.all<{
			did: string;
			handle: string | null;
			pds: string | null;
			uri: string | null;
			rkey: string | null;
			cid: string | null;
			record: string | null;
			time_us: number | null;
			hidden: number;
		}>();
	// Lookups are given out in page order, so that the first undecided author always gets one.
	const byDid = new Map((results ?? []).map((row) => [row.did, row]));
	const rows = dids.flatMap((did) => byDid.get(did) ?? []);
	const lookup = new Set<string>();
	for (const row of rows) {
		if (row.handle && row.pds) continue;
		if (budget.lookups > 0) {
			budget.lookups--;
			lookup.add(row.did);
		} else deferred.add(row.did);
	}
	await Promise.all(
		rows.map(async (row) => {
			if (deferred.has(row.did)) return;
			let handle = row.handle;
			if (handle && row.pds && (!row.pds.startsWith('https://') || isBridgy(handle, row.pds)))
				return;
			if (lookup.has(row.did)) {
				const actor = await loadActor(row.did).catch(() => undefined);
				if (!actor || actor.did !== row.did) return;
				handle = actor.handle;
			}
			if (!handle) return;
			const value = row.record ? JSON.parse(row.record) : undefined;
			result.set(row.did, {
				did: row.did,
				handle,
				labels: extractSelfLabels(value),
				hidden: !!row.hidden,
				entry:
					row.uri && value !== undefined && !row.hidden
						? format(
								{
									uri: row.uri,
									did: row.did,
									rkey: row.rkey ?? 'self',
									cid: row.cid,
									record: row.record,
									time_us: Number(row.time_us),
									collection: PROFILE
								},
								value
							)
						: undefined
			});
		})
	);
	return { result, deferred };
}

/**
 * The records Discover would show, in the order given, with what was asked for hydrated.
 * Three queries at most, whatever the page size.
 */
async function present(
	db: Database,
	config: ResolvedContrailConfig,
	rows: (RecordRow & { counts?: Record<string, number> })[],
	params: Params,
	budget: Budget
) {
	const docs = rows.map((row) => ({ row, value: row.record ? JSON.parse(row.record) : null }));
	const sites = [
		...new Set(docs.flatMap(({ value }) => (typeof value?.site === 'string' ? [value.site] : [])))
	];
	const publications = new Map<string, Formatted>();
	if (sites.length) {
		const table = recordsTableName('publication');
		const { results } = await db
			.prepare(
				`SELECT uri, did, rkey, cid, record, time_us FROM ${table} r
				WHERE uri IN (${marks(sites.length)}) AND ${visibleRecordSql('r')}`
			)
			.bind(...sites)
			.all<Omit<RecordRow, 'collection' | 'indexed_at'>>();
		for (const row of results ?? []) {
			const value = row.record ? JSON.parse(row.record) : null;
			publications.set(row.uri, format({ ...row, collection: PUBLICATION_COLLECTION }, value));
		}
	}
	const { result: profiles, deferred } = await loadProfiles(
		db,
		[...new Set(docs.map(({ row }) => row.did))],
		budget
	);
	const collection = nsidForShortName(config, 'document') ?? 'site.standard.document';

	const records: Formatted[] = [];
	for (const { row, value } of docs) {
		const publication = publications.get(value?.site);
		const author = profiles.get(row.did);
		if (!publication || !author || author.hidden) continue;
		const parsed = parseAnyPublication(publication.did, publication.rkey, publication.value);
		if (!parsed) continue;
		// Unparseable posts are not shown on the site either.
		if (!publicationPost({ did: row.did as `did:${string}:${string}` }, parsed, row.rkey, value))
			continue;
		const labels = [extractSelfLabels(value), extractSelfLabels(publication.value), author.labels];
		if (shouldExcludeFromPublicFeeds(...labels)) continue;
		if (author.labels.includes(NO_UNAUTHENTICATED)) continue;
		const record = format({ ...row, collection }, listedValue(value));
		const recommends = row.counts?.['recommend'];
		if (recommends) record.recommendsCount = recommends;
		if (params.hydratePublication) record.publication = publication;
		records.push(record);
	}
	const shown = new Set(records.map((record) => record.did));
	return {
		records,
		/** The first row whose author could not be looked up within the budget. */
		stop: docs.findIndex(({ row }) => deferred.has(row.did)),
		...(params.profiles
			? {
					profiles: [...shown].map((did) => {
						const author = profiles.get(did)!;
						return author.entry
							? { ...withoutTime(author.entry), handle: author.handle }
							: { did, handle: author.handle };
					})
				}
			: {})
	};
}

export type ApiResponse = Omit<Awaited<ReturnType<typeof present>>, 'stop'> & {
	cursor?: string;
};

/**
 * Rounds of reading at most. Labels and profiles are checked after the query, so a round can
 * come back short; each round reads a little more than is missing, and the cursor is put after
 * the last row used, so that no post is passed over.
 */
export const MAX_ROUNDS = 3;
/** A page further on reads less: it costs the most, and is the least likely to be wanted. */
const CURSORED_ROUNDS = 2;
const batch = (missing: number) => Math.min(MAX_LIMIT, Math.max(missing * 2, 10));

type Contrail = { config: ResolvedContrailConfig; query: QueryFn };
type Row = RecordRow & { counts?: Record<string, number> };
/** `after(i)`: the cursor for what follows row `i`; `end`: what follows all of them. */
type Read = { rows: Row[]; after: (index: number) => string; end?: string };

async function fill(
	db: Database,
	contrail: Contrail,
	params: Params,
	read: (size: number, cursor: string | undefined) => Promise<Read>,
	/** The request had no cursor: `params.cursor` is only where the list starts. */
	initial = !params.cursor
): Promise<ApiResponse> {
	const records: Formatted[] = [];
	const profiles = new Map<string, unknown>();
	let cursor = params.cursor;
	const budget = { lookups: MAX_LOOKUPS };
	const rounds = params.cursor && !initial ? CURSORED_ROUNDS : MAX_ROUNDS;
	let stopped = false;
	for (let round = 0; round < rounds && records.length < params.limit && !stopped; round++) {
		const page = await read(batch(params.limit - records.length), cursor);
		const shown = await present(db, contrail.config, page.rows, params, budget);
		const kept = new Map(shown.records.map((record) => [record.uri, record]));
		const before = cursor;
		cursor = page.end;
		for (const [index, row] of page.rows.entries()) {
			if (index === shown.stop) {
				// Not known yet: the next page starts here.
				cursor = index > 0 ? page.after(index - 1) : before;
				stopped = true;
				break;
			}
			const record = kept.get(row.uri);
			if (record) records.push(record);
			if (records.length === params.limit) {
				if (index < page.rows.length - 1) cursor = page.after(index);
				break;
			}
		}
		for (const profile of shown.profiles ?? [])
			if (records.some((record) => record.did === profile.did)) profiles.set(profile.did, profile);
		if (!cursor) break;
	}
	return {
		records,
		...(params.profiles ? { profiles: [...profiles.values()] as ApiResponse['profiles'] } : {}),
		...(cursor ? { cursor } : {})
	};
}

/** Contrail's cursor for newest-first pages, after this row. */
const timeCursor = (row: Row) =>
	btoa(JSON.stringify({ t: Number(row.time_us), u: row.uri, k: 'time' }))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replace(/=+$/, '');

/** Newest posts first. */
export async function listDiscover(
	db: Database,
	contrail: Contrail,
	params: Params
): Promise<ApiResponse> {
	if (params.cursor) await checkTimeCursor(db, params.cursor);
	const where = await source(db, contrail.config);
	return fill(db, contrail, params, async (limit, cursor) => {
		const { records, cursor: end } = await contrail.query(
			'document',
			{ limit, cursor, source: where },
			db
		);
		return { rows: records, end, after: (index) => timeCursor(records[index]) };
	});
}

type QueryFn = (
	collection: string,
	options: { limit: number; cursor?: string; source: RecordSource },
	db: Database
) => Promise<{ records: Row[]; cursor?: string }>;

/**
 * Discover's ranking, best first, from the hourly table. The cursor is a position in it: when
 * the ranking is refreshed, a client paging through may see a post twice or miss one.
 */
export async function listHot(
	db: Database,
	contrail: Contrail,
	params: Params
): Promise<ApiResponse> {
	const start = hotOffset(params.cursor);
	const ranked = await storedRanking(db);
	if (start > ranked.length) throw new InvalidRequest('Invalid cursor');
	const where = await source(db, contrail.config);
	const read = async (limit: number, cursor: string | undefined): Promise<Read> => {
		const offset = Number(cursor);
		const uris = ranked.slice(offset, offset + limit);
		const next = offset + uris.length;
		const end = next < ranked.length ? String(next) : undefined;
		if (!uris.length) return { rows: [], end, after: () => String(next) };
		const { records } = await contrail.query(
			'document',
			{
				limit: uris.length,
				source: {
					conditions: [...(where.conditions ?? []), `r.uri IN (${marks(uris.length)})`],
					params: [...(where.params ?? []), ...uris]
				}
			},
			db
		);
		const byUri = new Map(records.map((record) => [record.uri, record]));
		const rows = uris.flatMap((uri) => byUri.get(uri) ?? []);
		// Positions in the ranking, not in `rows`: missing posts still take a place.
		return {
			rows,
			end,
			after: (index) => String(uris.indexOf(rows[index].uri) + offset + 1)
		};
	};
	return fill(db, contrail, { ...params, cursor: String(start) }, read, !params.cursor);
}
