import { Contrail, getServingSourcePosition, MAX_NOTIFY_URIS } from '@atmo-dev/contrail';
import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import config from '../../contrail.config.js';
import { hotRanking } from './hot.js';
import { lexicons } from '../../../../lexicons/generated/index.js';

const contrail = new Contrail({ ...config, lexicons });
const initialized = new WeakMap<D1Database, Promise<void>>();

export async function initIndex(db: D1Database) {
	let ready = initialized.get(db);
	if (!ready) {
		ready = contrail.init(db, { deferModerationPolicyJob: true }).catch((cause) => {
			initialized.delete(db);
			throw cause;
		});
		initialized.set(db, ready);
	}
	await ready;
	return contrail;
}

export async function index() {
	const db = env.DB;
	if (!db) error(503, 'Blog index unavailable');
	return { db, contrail: await initIndex(db) };
}

/** PDS writes are authoritative. If immediate notification fails, live ingestion catches up. */
export async function notify(uris: string | string[]) {
	try {
		const { contrail, db } = await index();
		const list = Array.isArray(uris) ? uris : [uris];
		for (let i = 0; i < list.length; i += MAX_NOTIFY_URIS) {
			const result = await contrail.notify(list.slice(i, i + MAX_NOTIFY_URIS), db);
			if (result.errors?.length) console.warn('[blog index] Some record updates were deferred');
		}
	} catch (cause) {
		console.error('[blog index] Immediate update failed', cause);
	}
}

export async function ingest(db: D1Database) {
	const index = await initIndex(db);
	// An empty database must get its starting position from an Alluvium bootstrap: starting at
	// the live head silently skips historical records. INDEX_FROM_LIVE accepts that.
	if (env.INDEX_FROM_LIVE !== 'true' && !(await getServingSourcePosition(db)))
		throw new Error('Backfill the blog index first');
	await index.ingest({ maxDrainMs: 20_000, maxCandidates: 250 }, db);
	// Keeps Discover's ranking fresh here, so that readers rarely wait for it.
	await hotRanking(db, index.config).catch((cause) =>
		console.error('[blog index] Ranking failed', cause)
	);
}
