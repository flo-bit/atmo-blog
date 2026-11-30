import {
	getDialect,
	recordsTableName,
	visibleRecordSql,
	type ContrailConfig,
	type PipelineQueryHandler
} from '@atmo-dev/contrail';

// The index of everyone's publications and posts. Loaded by the Contrail CLI as well as the
// app, so it imports nothing from the app.

const PUBLICATION = 'site.standard.publication';
/** Bridgy Fed keeps all its accounts on one server and under these handles. */
const BRIDGY_PDS = 'https://atproto.brid.gy';
const BRIDGY_HANDLE = '%.brid.gy';

/**
 * Only posts in a publication record. standard.site also allows `site` to be a plain web
 * address, which is what bridges use for the millions of pages they mirror; this app shows
 * a post under its publication, so it has no use for those.
 */
const inPublication = (record: Record<string, unknown>) =>
	typeof record.site === 'string' &&
	/^at:\/\/did:[a-z]+:[^/]+\/site\.standard\.publication\/[^/]+$/.test(record.site);

/**
 * Leaves out records of bridged accounts the index knows the identity of. Unknown accounts
 * pass: pages resolve the account themselves (`loadActor`) and refuse bridged ones.
 */
export const notBridged = {
	condition: `NOT EXISTS (SELECT 1 FROM identities i
				WHERE i.did = r.did AND (i.pds = ? OR LOWER(i.handle) LIKE ?))`,
	params: [BRIDGY_PDS, BRIDGY_HANDLE]
} as const;

export const discoverSource: PipelineQueryHandler = async (db) => {
	const dialect = getDialect(db);
	const site = dialect.jsonExtract('r.record', 'site');
	const discover = dialect.jsonExtract('p.record', 'preferences.showInDiscover');
	return {
		conditions: [
			`EXISTS (SELECT 1 FROM ${recordsTableName('publication')} p
				WHERE p.uri = ${site} AND p.did = r.did AND p.rkey NOT LIKE 'blento.%'
				AND COALESCE(CAST(${discover} AS TEXT), '') NOT IN ('0', 'false')
				AND ${visibleRecordSql('p')})`,
			notBridged.condition
		],
		params: [...notBridged.params]
	};
};

export const config: ContrailConfig = {
	namespace: 'blog.atmo.index',
	jetstreams: ['https://jetstream.us-east.bsky.network'],
	orderedSource: { source: 'jetstream', epoch: 'atmo-blog-2026-11' },
	collections: {
		publication: {
			collection: PUBLICATION,
			relations: {
				documents: { collection: 'document', field: 'site' },
				subscriptions: { collection: 'subscription', field: 'publication' }
			}
		},
		document: {
			collection: 'site.standard.document',
			// Newest first means newest published; a date in the future counts as now.
			timeField: 'publishedAt',
			recordFilter: inPublication,
			// Most documents on the network are rejected: they must not cost a row each.
			recordFilterTombstones: false,
			queryable: { site: {} },
			references: { publication: { collection: 'publication', field: 'site' } },
			relations: { recommends: { collection: 'recommend', field: 'document' } },
			pipelineQueries: { listDiscover: discoverSource }
		},
		subscription: {
			collection: 'site.standard.graph.subscription',
			queryable: { publication: {} }
		},
		recommend: {
			collection: 'site.standard.graph.recommend',
			queryable: { document: {} }
		},
		settings: { collection: 'blog.atmo.settings' }
	}
};

export default config;
