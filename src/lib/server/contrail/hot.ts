import {
	getDialect,
	recordsTableName,
	visibleRecordSql,
	type Database,
	type ResolvedContrailConfig
} from '@atmo-dev/contrail';
import { discoverSource } from '../../contrail.config.js';
import { HOT_DAYS, hotScore } from '../../hot.js';

const DAY_US = 86_400_000_000;

/** Recently published posts that other people recommend, best first. */
export async function hotUris(db: Database, config: ResolvedContrailConfig, nowUs: number) {
	const dialect = getDialect(db);
	const source = await discoverSource(db, new URLSearchParams(), config);
	const since = nowUs - HOT_DAYS * DAY_US;
	const documentUri = dialect.jsonExtract('c.record', 'document');
	// Starts from the window's recommendations, which the index finds by time. One for a
	// post in the window is itself in the window, so none are missed. Ranked here, not in
	// SQL: these are a few hundred posts a month.
	const { results } = await db
		.prepare(
			`SELECT r.uri, r.time_us, COUNT(DISTINCT c.did) AS recommends
			FROM ${recordsTableName('recommend')} c
			JOIN ${recordsTableName('document')} r ON r.uri = ${documentUri}
			WHERE c.time_us > ? AND r.time_us > ? AND c.did <> r.did
				AND ${visibleRecordSql('c')} AND ${visibleRecordSql('r')}
				AND ${(source.conditions ?? []).join(' AND ')}
			GROUP BY r.uri, r.time_us`
		)
		.bind(since, since, ...(source.params ?? []))
		.all<{ uri: string; time_us: number; recommends: number }>();
	return results
		.map(({ uri, time_us, recommends }) => ({
			uri,
			score: hotScore(recommends, (nowUs - time_us) / DAY_US)
		}))
		.sort((a, b) => b.score - a.score || (a.uri < b.uri ? -1 : 1))
		.map(({ uri }) => uri);
}

const TTL_MS = 60 * 60 * 1000;
type Ranking = { at: number; uris: string[] };
const held = new WeakMap<object, Ranking>();
const tableReady = new WeakMap<object, Promise<void>>();
const inflight = new WeakMap<object, Promise<string[]>>();
const peeked = new WeakMap<object, Ranking & { read: number }>();

function ensureHotTable(db: Database): Promise<void> {
	let ready = tableReady.get(db);
	if (!ready) {
		ready = db
			.prepare(
				`CREATE TABLE IF NOT EXISTS blog_hot (
					id INTEGER PRIMARY KEY CHECK (id = 1), computed_at INTEGER NOT NULL, uris TEXT NOT NULL)`
			)
			.run()
			.then(() => undefined)
			.catch((cause) => {
				tableReady.delete(db);
				throw cause;
			});
		tableReady.set(db, ready);
	}
	return ready;
}

/**
 * The ranking as last worked out, however old, without working it out: for the public API,
 * which must not let a burst of requests compute it. Scheduled ingestion keeps it fresh.
 * Read from the table at most once a minute per isolate.
 */
export async function storedRanking(db: Database, nowMs = Date.now()): Promise<string[]> {
	const cached = held.get(db);
	if (cached && nowMs - cached.at < TTL_MS) return cached.uris;
	const peek = peeked.get(db);
	if (peek && nowMs - peek.read < 60_000) return peek.uris;
	// No table yet: nothing ranked yet.
	const row = await db
		.prepare('SELECT computed_at, uris FROM blog_hot WHERE id = 1')
		.first<{ computed_at: number; uris: string }>()
		.catch(() => null);
	const uris: string[] = row ? JSON.parse(row.uris) : [];
	peeked.set(db, { at: Number(row?.computed_at ?? 0), read: nowMs, uris });
	return uris;
}
/**
 * The ranking, worked out at most once an hour. It is kept in the index database, so every
 * worker serves the same list, and in memory, so most requests do not read it at all.
 * Concurrent misses in the same isolate share one computation.
 */
export async function hotRanking(db: Database, config: ResolvedContrailConfig, nowMs = Date.now()) {
	const fresh = (ranking?: Ranking) => !!ranking && nowMs - ranking.at < TTL_MS;
	const cached = held.get(db);
	if (fresh(cached)) return cached!.uris;
	const existing = inflight.get(db);
	if (existing) return existing;

	const work = (async () => {
		await ensureHotTable(db);
		const row = await db
			.prepare('SELECT computed_at, uris FROM blog_hot WHERE id = 1')
			.first<{ computed_at: number; uris: string }>();
		let ranking: Ranking | undefined = row
			? { at: Number(row.computed_at), uris: JSON.parse(row.uris) }
			: undefined;
		if (!fresh(ranking)) {
			ranking = { at: nowMs, uris: await hotUris(db, config, nowMs * 1000) };
			await db
				.prepare(
					`INSERT INTO blog_hot (id, computed_at, uris) VALUES (1, ?, ?)
					ON CONFLICT(id) DO UPDATE SET computed_at = excluded.computed_at, uris = excluded.uris`
				)
				.bind(ranking.at, JSON.stringify(ranking.uris))
				.run();
		}
		held.set(db, ranking!);
		return ranking!.uris;
	})().finally(() => {
		if (inflight.get(db) === work) inflight.delete(db);
	});
	inflight.set(db, work);
	return work;
}
