import { Contrail, createIngestEvent, ingestRecords } from '@atmo-dev/contrail';
import { createSqliteDatabase } from '@atmo-dev/contrail/sqlite';
import { describe, expect, it } from 'vitest';
import config, { discoverSource } from '../../contrail.config.js';

const DOC = 'site.standard.document';
const PUB = 'site.standard.publication';
const did = (name: string) => `did:plc:${name}`;
const blog = (name: string) => `at://${did(name)}/${PUB}/blog`;
const now = Date.parse('2026-11-17T00:00:00Z') * 1000;

function put(actor: string, collection: string, rkey: string, value: Record<string, unknown>) {
	return createIngestEvent({
		did: did(actor),
		collection,
		rkey,
		operation: 'create',
		cid: `cid-${actor}-${rkey}`,
		value,
		timeUs: now
	});
}

function publication(actor: string, enabled?: boolean) {
	return put(actor, PUB, 'blog', {
		name: actor,
		url: `https://${actor}.example`,
		preferences: enabled === undefined ? {} : { showInDiscover: enabled }
	});
}

function document(actor: string, rkey: string, day: number, site = blog(actor)) {
	return put(actor, DOC, rkey, { site, title: rkey, publishedAt: `2026-11-${day}T00:00:00Z` });
}

async function setup() {
	const db = createSqliteDatabase(':memory:');
	const contrail = new Contrail({ ...config, db });
	await contrail.init();
	return { db, contrail };
}

describe('blog index', () => {
	it('skips loose web documents without storing their bodies or tombstones', async () => {
		const { db, contrail } = await setup();
		await ingestRecords(
			db,
			[document('bridge', 'mirror', 15, 'https://news.example')],
			contrail.config
		);
		expect((await contrail.query('document')).records).toEqual([]);
		expect(await db.prepare('SELECT uri FROM record_versions').first()).toBeNull();
	});

	it('lists recent published posts in cursor order, excluding opt-outs and bridged accounts', async () => {
		const { db, contrail } = await setup();
		await ingestRecords(
			db,
			[
				publication('normal'),
				publication('optout', false),
				publication('pds'),
				publication('handle'),
				document('normal', 'older', 12),
				document('normal', 'newer', 13),
				document('optout', 'hidden', 14),
				document('pds', 'bridged-pds', 14),
				document('handle', 'bridged-handle', 14),
				document('missing', 'missing', 15),
				document('different', 'wrong-repo', 15, blog('normal'))
			],
			contrail.config
		);
		await db
			.prepare(
				'INSERT INTO identities (did, handle, pds, resolved_at) VALUES (?, ?, ?, 0), (?, ?, ?, 0)'
			)
			.bind(
				did('pds'),
				'custom.example',
				'https://atproto.brid.gy',
				did('handle'),
				'example.web.brid.gy',
				null
			)
			.run();
		const source = await discoverSource(db, new URLSearchParams(), contrail.config);
		const first = await contrail.query('document', { limit: 1, source });
		expect(first.records.map((record) => record.rkey)).toEqual(['newer']);
		expect(first.cursor).toBeTruthy();
		const next = await contrail.query('document', { limit: 1, source, cursor: first.cursor });
		expect(next.records.map((record) => record.rkey)).toEqual(['older']);
		// Hidden from Discover, not taken down from its direct publication page.
		expect((await contrail.query('document', { did: did('optout') })).records).toHaveLength(1);
	});
});
