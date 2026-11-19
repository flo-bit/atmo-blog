import {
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
	const source = await discoverSource(db, new URLSearchParams(), config);
	const since = nowUs - HOT_DAYS * DAY_US;
	// Starts from the window's recommendations, which the index finds by time. One for a
	// post in the window is itself in the window, so none are missed. Ranked here, not in
	// SQL: these are a few hundred posts a month.
	const { results } = await db
		.prepare(
			`SELECT r.uri, r.time_us, COUNT(DISTINCT c.did) AS recommends
			FROM ${recordsTableName('recommend')} c
			JOIN ${recordsTableName('document')} r ON r.uri = json_extract(c.record, '$.document')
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
