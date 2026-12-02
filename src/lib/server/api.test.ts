import { Contrail, createIngestEvent, ingestRecords, recordTimeUs } from '@atmo-dev/contrail';
import { createSqliteDatabase } from '@atmo-dev/contrail/sqlite';
import { describe, expect, it, vi } from 'vitest';
import config from '../contrail.config.js';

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
import { InvalidRequest, listDiscover, listHot, parseParams } from './api.js';

const DOC = 'site.standard.document';
const PUB = 'site.standard.publication';
const PROFILE = 'app.bsky.actor.profile';
const did = (name: string) => `did:plc:${name}`;
const now = Date.parse('2026-11-17T00:00:00Z') * 1000;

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
