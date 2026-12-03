import { Contrail, createIngestEvent, ingestRecords, recordTimeUs } from '@atmo-dev/contrail';
import { createSqliteDatabase } from '@atmo-dev/contrail/sqlite';
import { describe, expect, it, vi } from 'vitest';
import config, { EXCLUDED_DIDS } from '../contrail.config.js';

// Accounts the index has no identity for are looked up as the pages do.
const lookups = vi.hoisted(() => ({ resolved: new Map<string, string>(), calls: [] as string[] }));
vi.mock('./repo.js', async (original) => ({
	...(await original<typeof import('./repo.js')>()),
	loadActor: async (did: string) => {
		lookups.calls.push(did);
		const handle = lookups.resolved.get(did);
		if (!handle) throw new Error('Not found');
		return { did, handle, pds: 'https://pds.example' };
	}
}));
import {
	InvalidRequest,
	MAX_DESCRIPTION,
	MAX_LOOKUPS,
	listDiscover,
	listHot,
	listedValue,
	parseParams
} from './api.js';

const DOC = 'site.standard.document';
const PUB = 'site.standard.publication';
const PROFILE = 'app.bsky.actor.profile';
const did = (name: string) => `did:plc:${name}`;
const now = Date.parse('2026-11-17T00:00:00Z') * 1000;
const cursorOf = (payload: object) =>
	btoa(JSON.stringify(payload)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

function put(actor: string, collection: string, rkey: string, value: Record<string, unknown>) {
	return createIngestEvent({
		did: did(actor),
		collection,
		rkey,
		operation: 'create',
		cid: `cid-${actor}-${rkey}`,
		value: { $type: collection, ...value },
		timeUs: recordTimeUs(value, collection, config, now)
	});
}

const labels = (...values: string[]) => ({
	labels: { $type: 'com.atproto.label.defs#selfLabels', values: values.map((val) => ({ val })) }
});

function author(
	name: string,
	options: { pub?: Record<string, unknown>; rkey?: string; day?: number; doc?: object } = {}
) {
	const rkey = options.rkey ?? 'blog';
	return [
		put(name, PUB, rkey, { name, url: `https://${name}.example`, ...options.pub }),
		put(name, DOC, 'post', {
			site: `at://${did(name)}/${PUB}/${rkey}`,
			path: '/post',
			title: `${name} post`,
			description: 'About it',
			textContent: 'The whole post',
			content: { $type: 'pub.leaflet.content', pages: [] },
			publishedAt: `2026-11-${options.day ?? 15}T00:00:00Z`,
			...options.doc
		})
	];
}

const AUTHORS = [
	'normal',
	'older',
	'optout',
	'blento',
	'bridgedpds',
	'bridgedhandle',
	'unknown',
	'resolvable',
	'hidden',
	'labeled',
	'labeledpub',
	'labeledprofile',
	'nologgedout',
	'hiddenpost'
];

async function setup() {
	const db = createSqliteDatabase(':memory:');
	const contrail = new Contrail({ ...config, db });
	await contrail.init();
	await ingestRecords(
		db,
		[
			...author('normal', { day: 16 }),
			...author('older', { day: 10 }),
			...author('optout', { pub: { preferences: { showInDiscover: false } } }),
			...author('blento', { rkey: 'blento.self' }),
			...author('bridgedpds'),
			...author('bridgedhandle'),
			...author('unknown'),
			...author('resolvable', { day: 11 }),
			...author('hidden'),
			...author('labeled', { doc: labels('porn') }),
			...author('labeledpub', { pub: labels('!hide') }),
			...author('labeledprofile'),
			put('labeledprofile', PROFILE, 'self', { displayName: 'L', ...labels('nudity') }),
			...author('nologgedout'),
			put('nologgedout', PROFILE, 'self', { displayName: 'N', ...labels('!no-unauthenticated') }),
			...author('hiddenpost'),
			put('normal', PROFILE, 'self', { displayName: 'Normal' })
		],
		contrail.config
	);
	for (const name of AUTHORS) {
		if (name === 'unknown' || name === 'resolvable') continue;
		const pds = name === 'bridgedpds' ? 'https://atproto.brid.gy' : 'https://pds.example';
		const handle = name === 'bridgedhandle' ? 'someone.web.brid.gy' : `${name}.example`;
		await db
			.prepare('INSERT INTO identities (did, handle, pds, resolved_at) VALUES (?, ?, ?, 0)')
			.bind(did(name), handle, pds)
			.run();
	}
	await db
		.prepare(
			`INSERT INTO moderation_hidden (subject, kind, cid) VALUES (?, 'account', ''), (?, 'label', '')`
		)
		.bind(did('hidden'), `at://${did('hiddenpost')}/${DOC}/post`)
		.run();
	lookups.resolved.set(did('resolvable'), 'resolvable.example');
	lookups.calls.length = 0;
	return { db, contrail };
}

const params = (query = '') => parseParams(new URLSearchParams(query));
const names = (records: { did: string }[]) => records.map((r) => r.did.replace('did:plc:', ''));

describe('public API filters', () => {
	it('listDiscover shows only what Discover would, newest first', async () => {
		const { db, contrail } = await setup();
		const result = await listDiscover(db, contrail, params());
		expect(names(result.records)).toEqual(['normal', 'resolvable', 'older']);
		// Only the two accounts without an identity in the index were looked up.
		expect(lookups.calls.sort()).toEqual([did('resolvable'), did('unknown')]);
	});

	it('listHot follows the stored ranking and applies the same filters', async () => {
		const { db, contrail } = await setup();
		const ranking = AUTHORS.map((name) => `at://${did(name)}/${DOC}/post`).reverse();
		await db.prepare('CREATE TABLE blog_hot (id INTEGER PRIMARY KEY, computed_at, uris)').run();
		await db.prepare('INSERT INTO blog_hot VALUES (1, 0, ?)').bind(JSON.stringify(ranking)).run();
		const result = await listHot(db, contrail, params('limit=50'));
		expect(names(result.records)).toEqual(['resolvable', 'older', 'normal']);
		expect(result.cursor).toBeUndefined();
	});

	it('listHot without a ranking is empty, and does not compute one', async () => {
		const { db, contrail } = await setup();
		expect((await listHot(db, contrail, params())).records).toEqual([]);
		expect(
			await db
				.prepare("SELECT name FROM sqlite_master WHERE name = 'blog_hot'")
				.first()
				.catch(() => null)
		).toBeNull();
	});

	it('lists posts without their text', async () => {
		const { db, contrail } = await setup();
		for (const list of [listDiscover, listHot]) {
			const { records } = await list(db, contrail, params('hydratePublication=true'));
			for (const record of records) {
				expect(record.value).not.toHaveProperty('content');
				expect(record.value).not.toHaveProperty('textContent');
				expect(record.value).toMatchObject({ title: expect.any(String), description: 'About it' });
			}
		}
		expect((await listDiscover(db, contrail, params())).records.length).toBeGreaterThan(0);
	});

	it('keeps only the fields a listing needs, with a bounded description', () => {
		const value = listedValue({
			$type: DOC,
			site: 'at://x',
			path: '/p',
			title: 'T',
			description: 'é'.repeat(MAX_DESCRIPTION + 50),
			publishedAt: '2026-11-16T00:00:00Z',
			tags: ['a'],
			content: { text: 'body' },
			textContent: 'body',
			text: 'body',
			translations: { de: { markdown: 'body' } },
			links: ['https://x.example'],
			blobs: []
		}) as Record<string, unknown>;
		expect(Object.keys(value).sort()).toEqual(
			['$type', 'description', 'path', 'publishedAt', 'site', 'tags', 'title'].sort()
		);
		expect(JSON.stringify(value)).not.toContain('body');
		expect(Array.from(value.description as string)).toHaveLength(MAX_DESCRIPTION);
	});

	it('leaves out accounts excluded from the index, even with rows stored before', async () => {
		const { db, contrail } = await setup();
		const excluded = EXCLUDED_DIDS[0];
		// As if stored before the account was excluded: written directly, past ingestion.
		const site = `at://${excluded}/${PUB}/blog`;
		await db
			.prepare(
				`INSERT INTO records_publication (uri, did, rkey, cid, record, time_us, indexed_at)
				VALUES (?, ?, 'blog', 'c1', ?, ?, ?)`
			)
			.bind(
				site,
				excluded,
				JSON.stringify({ $type: PUB, name: 'x', url: 'https://x.example' }),
				now,
				now
			)
			.run();
		await db
			.prepare(
				`INSERT INTO records_document (uri, did, rkey, cid, record, time_us, indexed_at)
				VALUES (?, ?, 'post', 'c2', ?, ?, ?)`
			)
			.bind(
				`at://${excluded}/${DOC}/post`,
				excluded,
				JSON.stringify({ $type: DOC, site, title: 'x', publishedAt: '2026-11-16T12:00:00Z' }),
				now,
				now
			)
			.run();
		await db
			.prepare('INSERT INTO identities (did, handle, pds, resolved_at) VALUES (?, ?, ?, 0)')
			.bind(excluded, 'x.example', 'https://pds.example')
			.run();
		const { records } = await listDiscover(db, contrail, params());
		expect(records.map((r) => r.did)).not.toContain(excluded);
	});

	it('looks up at most MAX_LOOKUPS unknown authors, and ends the page before the next', async () => {
		const { db, contrail } = await setup();
		const events = [];
		for (let i = 0; i < MAX_LOOKUPS + 5; i++) {
			const name = `new${String(i).padStart(2, '0')}`;
			lookups.resolved.set(did(name), `${name}.example`);
			// Newer than everything else, newest first by number.
			events.push(
				...author(name, {
					day: 16,
					doc: { publishedAt: `2026-11-16T12:${String(59 - i).padStart(2, '0')}:00Z` }
				})
			);
		}
		await ingestRecords(db, events, contrail.config);
		lookups.calls.length = 0;
		const first = await listDiscover(db, contrail, params('limit=50'));
		expect(lookups.calls).toHaveLength(MAX_LOOKUPS);
		expect(first.records).toHaveLength(MAX_LOOKUPS);
		expect(first.cursor).toBeTruthy();
		lookups.calls.length = 0;
		const next = await listDiscover(db, contrail, params(`limit=50&cursor=${first.cursor}`));
		expect(names(next.records).slice(0, 5)).toEqual(['new20', 'new21', 'new22', 'new23', 'new24']);
		expect(new Set([...first.records, ...next.records].map((r) => r.uri)).size).toBe(
			first.records.length + next.records.length
		);
	});

	it('hydrates the publication and the profiles of shown authors only', async () => {
		const { db, contrail } = await setup();
		const result = await listDiscover(
			db,
			contrail,
			params('limit=1&hydratePublication=true&profiles=true')
		);
		const [record] = result.records;
		expect(record.uri).toBe(`at://${did('normal')}/${DOC}/post`);
		expect((record.publication as { uri: string }).uri).toBe(`at://${did('normal')}/${PUB}/blog`);
		expect(result.profiles).toEqual([
			expect.objectContaining({
				did: did('normal'),
				handle: 'normal.example',
				value: expect.objectContaining({ displayName: 'Normal' })
			})
		]);
		const plain = await listDiscover(db, contrail, params('limit=1'));
		expect(plain.records[0].publication).toBeUndefined();
		expect(plain).not.toHaveProperty('profiles');
	});
});

describe('public API cursors', () => {
	it('pages listDiscover with its cursor', async () => {
		const { db, contrail } = await setup();
		const first = await listDiscover(db, contrail, params('limit=1'));
		expect(names(first.records)).toEqual(['normal']);
		const second = await listDiscover(db, contrail, params(`limit=1&cursor=${first.cursor}`));
		expect(names(second.records)).toEqual(['resolvable']);
		const third = await listDiscover(db, contrail, params(`limit=5&cursor=${second.cursor}`));
		expect(names(third.records)).toEqual(['older']);
		expect(third.cursor).toBeUndefined();
	});

	it('pages listHot by position', async () => {
		const { db, contrail } = await setup();
		await db.prepare('CREATE TABLE blog_hot (id INTEGER PRIMARY KEY, computed_at, uris)').run();
		await db
			.prepare('INSERT INTO blog_hot VALUES (1, 0, ?)')
			.bind(JSON.stringify(['normal', 'older'].map((n) => `at://${did(n)}/${DOC}/post`)))
			.run();
		const first = await listHot(db, contrail, params('limit=1'));
		expect(names(first.records)).toEqual(['normal']);
		expect(first.cursor).toBe('1');
		const next = await listHot(db, contrail, params('limit=1&cursor=1'));
		expect(names(next.records)).toEqual(['older']);
		expect(next.cursor).toBeUndefined();
		await expect(listHot(db, contrail, params('cursor=9'))).rejects.toThrow(InvalidRequest);
	});

	it('refuses cursors that are not its own', async () => {
		const { db, contrail } = await setup();
		for (const cursor of ['abc', btoa('{"k":"search","t":1,"u":"at://x"}'), '!!']) {
			await expect(listDiscover(db, contrail, params(`cursor=${cursor}`))).rejects.toThrow(
				InvalidRequest
			);
		}
		// Well formed, but outside the index: before its oldest post, or in the future.
		const u = `at://${did('normal')}/${DOC}/post`;
		for (const t of [0, 1, now - 30 * 86_400_000_000, Date.now() * 1000 + 3_600_000_000]) {
			await expect(
				listDiscover(db, contrail, params(`cursor=${cursorOf({ t, u, k: 'time' })}`))
			).rejects.toThrow(InvalidRequest);
		}
		await expect(
			listDiscover(db, contrail, params(`cursor=${cursorOf({ t: now, u, k: 'time' })}`))
		).resolves.toBeTruthy();
		await expect(listHot(db, contrail, params('cursor=-1'))).rejects.toThrow(InvalidRequest);
		await expect(listHot(db, contrail, params('cursor=12345'))).rejects.toThrow(InvalidRequest);
	});
});

describe('public API parameters', () => {
	it('defaults and accepts valid values', () => {
		expect(params()).toEqual({ limit: 25, hydratePublication: false, profiles: false });
		expect(params('limit=50&profiles=true&hydratePublication=false&cursor=x')).toEqual({
			limit: 50,
			cursor: 'x',
			profiles: true,
			hydratePublication: false
		});
	});

	it.each([
		'limit=0',
		'limit=51',
		'limit=200',
		'limit=1.5',
		'limit=abc',
		'limit=',
		'limit=1&limit=2',
		'profiles=yes',
		'actor=alice',
		'sort=recommendsCount',
		'hydrateRecommends=5',
		'cursor=',
		`cursor=${'a'.repeat(513)}`
	])('refuses %s', (query) => {
		expect(() => params(query)).toThrow(InvalidRequest);
	});
});
