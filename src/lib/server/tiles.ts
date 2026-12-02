import { isHttpError } from '@sveltejs/kit';
import { loadTileCard, parseTilePointer, type TileCard } from '@atmo-dev/kit/tiles-data';
import { evaluateModeration } from '../moderation.js';
import { imageUrl } from '../site.js';
import { cachedRead } from './edge-cache.js';
import { loadActor, loadProfile, type Actor, type Profile } from './repo.js';

const HOUR = 60 * 60;

export type TileVerdict = Pick<TileCard, 'playable' | 'reason' | 'warning'>;

/**
 * Whether a tile by this account may be played here: by its account's labels, as for posts.
 * `undefined` is an account that is not shown here at all (unknown, or bridged).
 */
export function tileVerdict(profile: Pick<Profile, 'labels'> | undefined): TileVerdict {
	if (!profile) return { playable: false, reason: 'This account is not shown here.' };
	const moderation = evaluateModeration(profile.labels);
	if (moderation.action === 'hide') return { playable: false, reason: 'Hidden by moderation.' };
	if (moderation.action === 'warn') return { warning: moderation.reasons.join(', ') };
	return {};
}

/**
 * `fetch` without following redirects. Workers refuse `redirect: 'error'` (a TypeError), which
 * Kit's `loadTileCard` asks for; here a redirect is a failure all the same.
 */
export const noRedirectFetch =
	(base: typeof fetch = fetch): typeof fetch =>
	async (input, init) => {
		const response = await base(input, { ...init, redirect: 'manual' });
		if (response.status >= 300 && response.status < 400)
			throw new Error('Redirects are not followed.');
		return response;
	};

type Deps = {
	fetch?: typeof fetch;
	actor?: (did: string) => Promise<Actor>;
	profile?: (actor: Actor) => Promise<Profile>;
	card?: typeof loadTileCard;
};

/**
 * The card of a tile's at-URI: the tile's own name, description and picture from its record,
 * the author's handle, and the verdict on the author. Null when it is not a tile's at-URI or
 * the record is not there. Nothing of the tile itself is loaded.
 *
 * The record is kept in the edge cache for an hour; the verdict is worked out every time from
 * the account's labels (themselves cached for minutes), so that a label takes effect soon.
 */
export async function tileCard(uri: string, deps: Deps = {}): Promise<TileCard | null> {
	const pointer = parseTilePointer(uri);
	if (!pointer) return null;
	// An account that is not shown here (none, or bridged) has its tiles not played here either;
	// one that could not be looked up just now is tried again in the browser.
	const actor = await (deps.actor ?? loadActor)(pointer.did).catch((cause) => {
		if (isHttpError(cause) && cause.status === 404) return undefined;
		throw cause;
	});
	const [cached, profile] = await Promise.all([
		cachedRead(`tile/${pointer.uri}`, HOUR, async () => ({
			card: await (deps.card ?? loadTileCard)(pointer, {
				fetch: noRedirectFetch(deps.fetch),
				signal: AbortSignal.timeout(5_000),
				// The handle is the one the account's own records name, below.
				handle: false,
				image: (did, cid) => imageUrl(did, cid, 'thumbnail')
			})
		})),
		actor ? (deps.profile ?? loadProfile)(actor) : undefined
	]);
	if (!cached.card) return null;
	return {
		...cached.card,
		author: { did: pointer.did, ...(actor ? { handle: actor.handle } : {}) },
		...tileVerdict(profile)
	};
}
