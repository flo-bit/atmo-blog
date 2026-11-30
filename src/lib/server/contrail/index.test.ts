import { Contrail, createIngestEvent, ingestRecords, recordTimeUs } from '@atmo-dev/contrail';
import { createSqliteDatabase } from '@atmo-dev/contrail/sqlite';
import { describe, expect, it } from 'vitest';
import config, { discoverSource } from '../../contrail.config.js';
import { hotRanking, hotUris } from './hot.js';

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
		// As ingestion dates a record: by its own time field, never later than when it was seen.
		timeUs: recordTimeUs(value, collection, config, now)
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
				document('normal', 'a-older', 12),
				document('normal', 'b-newer', 13),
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
		expect(first.records.map((record) => record.rkey)).toEqual(['b-newer']);
		expect(first.cursor).toBeTruthy();
		const next = await contrail.query('document', { limit: 1, source, cursor: first.cursor });
		expect(next.records.map((record) => record.rkey)).toEqual(['a-older']);
		// Hidden from Discover, not taken down from its direct publication page.
		expect((await contrail.query('document', { did: did('optout') })).records).toHaveLength(1);
	});

	it('counts and pages one publication, and follows a post being written and deleted', async () => {
		const { db, contrail } = await setup();
		const other = `at://${did('normal')}/${PUB}/other`;
		await ingestRecords(
			db,
			[
				publication('normal'),
				document('normal', 'first', 12),
				document('normal', 'second', 13),
				document('normal', 'elsewhere', 14, other)
			],
			contrail.config
		);
		const count = async () =>
			(await contrail.query(PUB, { did: did('normal') })).records[0].counts?.document;
		expect(await count()).toBe(2);

		const page = { did: did('normal'), filters: { site: blog('normal') }, limit: 1 };
		const first = await contrail.query('document', page);
		expect(first.records.map((record) => record.rkey)).toEqual(['second']);
		const next = await contrail.query('document', { ...page, cursor: first.cursor });
		expect(next.records.map((record) => record.rkey)).toEqual(['first']);

		await ingestRecords(db, [document('normal', 'third', 15)], contrail.config);
		expect(await count()).toBe(3);
		await ingestRecords(
			db,
			[
				createIngestEvent({
					did: did('normal'),
					collection: DOC,
					rkey: 'third',
					operation: 'delete',
					timeUs: now + 1
				})
			],
			contrail.config
		);
		expect(await count()).toBe(2);
		expect((await contrail.query('document', page)).records[0].rkey).toBe('second');
	});

	it("ranks recent posts by other people's recommendations, fading with age", async () => {
		const { db, contrail } = await setup();
		const recommend = (actor: string, by: string) =>
			put(by, 'site.standard.graph.recommend', `${actor}-${by}`, {
				document: `at://${did(actor)}/${DOC}/post`,
				createdAt: '2026-11-16T12:00:00Z'
			});
		const post = (actor: string, publishedAt: string) =>
			put(actor, DOC, 'post', { site: blog(actor), title: actor, publishedAt });
		const recent = '2026-11-16T00:00:00Z';
		await ingestRecords(
			db,
			[
				...['fresh', 'loved', 'own', 'none', 'old', 'optout'].map((actor) =>
					publication(actor, actor === 'optout' ? false : undefined)
				),
				post('fresh', recent),
				post('loved', '2026-11-10T00:00:00Z'),
				post('own', recent),
				post('none', recent),
				post('old', '2026-10-01T00:00:00Z'),
				post('optout', recent),
				recommend('fresh', 'a'),
				...['a', 'b', 'c', 'd', 'e', 'f'].map((by) => recommend('loved', by)),
				// One's own recommendation, an old post, and an opted-out blog do not count.
				recommend('own', 'own'),
				recommend('old', 'a'),
				recommend('optout', 'a')
			],
			contrail.config
		);
		const rkeys = (await hotUris(db, contrail.config, now)).map((uri) => uri.split('/')[2]);
		// 6 recommendations after a week (6 / 9^1.5) still beat 1 after a day (1 / 3^1.5).
		expect(rkeys).toEqual([did('loved'), did('fresh')]);

		// Served from the stored ranking for an hour, then worked out again.
		const at = now / 1000;
		const minutes = (count: number) => at + count * 60_000;
		const [first, second] = await Promise.all([
			hotRanking(db, contrail.config, at),
			hotRanking(db, contrail.config, at)
		]);
		expect(first).toHaveLength(2);
		expect(second).toEqual(first);
		await ingestRecords(db, [recommend('none', 'a')], contrail.config);
		expect(await hotRanking(db, contrail.config, minutes(59))).toHaveLength(2);
		expect(await hotRanking(db, contrail.config, minutes(61))).toHaveLength(3);
	});
});
