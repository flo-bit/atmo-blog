import { loadActor, loadProfile } from '#lib/server/repo.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ params, locals }) => {
	const actor = await loadActor(params.actor);
	return { profile: await loadProfile(actor), owner: locals.did === actor.did };
};
