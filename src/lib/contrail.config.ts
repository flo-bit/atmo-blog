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

/** Never stored. Bulk feeds and archives, not blogs. */
export const EXCLUDED_DIDS = [
	'did:plc:oql6ds5vnff4ugar6rruliwd', // drivepatents.com: patent feed
	'did:plc:e24okfpxr7ctcbmruijop5gp', // jcrt.org: journal archive
	'did:plc:4yp6cg5mvnn4ecrs4o5hjmih', // color.pizza: color name list
	'did:plc:l4edfel22exejp7mewt6f3ky', // techdirt.com: media company
	'did:plc:llnmp5t7s3u4dzjqyhp76h62', // crownnote.com: chart feed
	'did:plc:tuj4ihtuielwdb7dfu7t3btk', // localstack.cloud: company blog
	'did:plc:qinncfejo7kleyzlcdetpx2o', // trendingonweibo.com: news feed
	'did:plc:ddke2xzsfihbeshbwhj4aezg', // slop.university: generated content
	'did:plc:qkobpefiozpozu4nldupr33i', // healthylife00.bsky.social: spam aggregator
	'did:plc:2s32mlusc66sjb256aenynfc', // destinationcharged.com: recall feed
	'did:plc:mftgmw4raxtalcekxixzhvw6', // malawi24.com: news outlet
	'did:plc:x6bnzgic7duwjxogg7zb3qas', // opensource.google: company blog
	'did:plc:jgg4dtdflzzemyvnybucnzdw', // ctaalertinsights.chicagotransitalerts.app: alert bot
	'did:plc:2smaxqlhd5ofpttc5naxkjcw' // tech.logue.bot: bot feed
];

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
			notBridged.condition,
			// Rows stored before an account was excluded stay in the index; never list them.
			`r.did NOT IN (${EXCLUDED_DIDS.map(() => '?').join(', ')})`
		],
		params: [...notBridged.params, ...EXCLUDED_DIDS]
	};
};

export const config: ContrailConfig = {
	namespace: 'blog.atmo.index',
	jetstreams: ['https://jetstream.us-east.bsky.network'],
	orderedSource: { source: 'jetstream', epoch: 'atmo-blog-2026-11' },
	// Never stored: the accounts above, and every bridged account.
	excludeRepos: {
		dids: EXCLUDED_DIDS,
		pds: [BRIDGY_PDS]
	},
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
