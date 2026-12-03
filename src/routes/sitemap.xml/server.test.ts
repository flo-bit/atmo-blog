import { Contrail, createIngestEvent, ingestRecords } from '@atmo-dev/contrail';
import { createSqliteDatabase } from '@atmo-dev/contrail/sqlite';
import { describe, expect, it, vi } from 'vitest';
import config from '#lib/contrail.config.js';

const state = vi.hoisted(() => ({ db: undefined as unknown, contrail: undefined as unknown }));
vi.mock('#lib/server/contrail/runtime.js', () => ({
	index: async () => ({ db: state.db, contrail: state.contrail })
}));

import { GET } from './+server.js';

const PUB = 'site.standard.publication';
const DOC = 'site.standard.document';
const did = (name: string) => `did:plc:${name}`;

function put(actor: string, collection: string, rkey: string, value: Record<string, unknown>) {
	return createIngestEvent({
		did: did(actor),
		collection,
		rkey,
		operation: 'create',
		cid: `cid-${actor}-${rkey}`,
		value,
		timeUs: Date.parse('2026-11-17T00:00:00Z') * 1000
	});
}

const native = (actor: string) => [
	put(actor, PUB, 'blog', {
		$type: PUB,
		name: actor,
		url: `https://atmo.blog/profile/${did(actor)}/publication/blog`
	}),
	put(actor, DOC, 'post', {
		$type: DOC,
		site: `at://${did(actor)}/${PUB}/blog`,
		path: '/article/post',
		title: 'Post',
		publishedAt: '2026-11-16T00:00:00Z',
		content: { $type: 'blog.atmo.content.markdown', text: 'Hello' }
	})
];

describe('sitemap', () => {
	it('lists native blogs and posts, but none of a bridged account', async () => {
		const db = createSqliteDatabase(':memory:');
		const contrail = new Contrail({ ...config, db });
		await contrail.init();
		await ingestRecords(
			db,
			[...native('normal'), ...native('pds'), ...native('handle')],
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
		state.db = db;
		state.contrail = contrail;

		const response = await GET({ url: new URL('https://atmo.blog/sitemap.xml') } as never);
		const xml = await response.text();
		expect(xml).toContain(`/profile/${did('normal')}/publication/blog`);
		expect(xml).toContain(`/profile/${did('normal')}/publication/blog/article/post<`);
		expect(xml).not.toContain(`/profile/${did('normal')}/article/`);
		expect(xml).not.toContain(did('pds'));
		expect(xml).not.toContain(did('handle'));
	});
});
