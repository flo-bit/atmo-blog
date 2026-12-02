import { DOCUMENT_COLLECTION as DOCUMENT, documentUri } from '@atmo-dev/kit/articles-data';
import { AT_RECORD } from '../site.js';
import type { IndexedRecord } from './contrail/records.js';
import { notify } from './contrail/runtime.js';
import { getSource, loadActor, type Actor } from './repo.js';

/**
 * For its author, the post as their account has it now: an edit made elsewhere shows at once,
 * and the index is told of it. Anyone else reads the index.
 */
export async function ownCopy(
	actor: Actor,
	rkey: string,
	indexed: IndexedRecord | undefined,
	owner: boolean,
	{ source = getSource, update = notify } = {}
): Promise<IndexedRecord | undefined> {
	if (!owner) return indexed;
	try {
		const current = await source(actor, DOCUMENT, rkey);
		if (!current?.cid || current.cid === indexed?.cid) return indexed;
		const uri = documentUri(actor.did, rkey);
		await update(uri);
		return {
			uri,
			did: actor.did,
			rkey,
			cid: current.cid,
			value: current.value,
			counts: indexed?.counts
		};
	} catch (cause) {
		console.error('[article] account copy unavailable; using the index', cause);
		return indexed;
	}
}

/**
 * Whether a Bluesky post was deleted, as its account says. `false` when that can't be told: an
 * account that does not answer is no reason to post again.
 */
export async function postGone(
	uri: string,
	{ actorOf = loadActor, source = getSource } = {}
): Promise<boolean> {
	const match = AT_RECORD.exec(uri);
	if (!match || match[2] !== 'app.bsky.feed.post') return false;
	try {
		return !(await source(await actorOf(match[1]), match[2], match[3]));
	} catch {
		return false;
	}
}
