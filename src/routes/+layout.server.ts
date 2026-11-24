import { getAuth } from '#lib/atproto/index.js';
import type { Publication } from '@atmo-dev/kit/articles-data';
import { BLUESKY_POST } from '#lib/site.js';
import { listPublications, loadActor, loadProfile, type Profile } from '#lib/server/repo.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	if (!locals.did) return { viewer: null, publications: [] as Publication[], canPost: false };
	const did = locals.did;
	// The session stands even when the account cannot be reached right now.
	const actor = await loadActor(did).catch(() => undefined);
	const [viewer, publications] = await Promise.all([
		actor ? loadProfile(actor) : ({ did, handle: did } satisfies Profile),
		actor ? listPublications(actor).catch((): Publication[] => []) : []
	]);
	// An unavailable token is not permission to post.
	const canPost = await getAuth()
		.api.can(BLUESKY_POST)
		.catch(() => false);
	return { viewer: viewer as Profile, publications, canPost };
};
