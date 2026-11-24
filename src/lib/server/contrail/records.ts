import type { QueryOptions } from '@atmo-dev/contrail';
import { index } from './runtime.js';

export type IndexedRecord = {
	uri: string;
	did: string;
	rkey: string;
	/** Names this version of the record. */
	cid?: string | null;
	value: unknown;
	counts?: Record<string, number>;
};

export async function queryIndex(
	collection: string,
	options: Omit<QueryOptions, 'collection'> = {}
) {
	const { db, contrail } = await index();
	const { records, cursor } = await contrail.query(collection, options, db);
	return {
		records: records.map(({ uri, did, rkey, cid, record, counts }) => ({
			uri,
			did,
			rkey,
			cid,
			value: record ? (JSON.parse(record) as unknown) : undefined,
			counts
		})),
		cursor
	};
}

export async function listIndexed(
	did: string,
	collection: string,
	pages = 5,
	filters?: QueryOptions['filters']
) {
	const records: IndexedRecord[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < pages; page++) {
		const next = await queryIndex(collection, { did, filters, cursor, limit: 200 });
		records.push(...next.records);
		cursor = next.cursor;
		if (!cursor) break;
	}
	return records;
}

export async function getIndexed(did: string, collection: string, rkey: string) {
	const { records } = await queryIndex(collection, {
		did,
		limit: 1,
		source: { conditions: ['r.uri = ?'], params: [`at://${did}/${collection}/${rkey}`] }
	});
	return records[0];
}
