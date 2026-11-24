import { redirect } from '@sveltejs/kit';
import { getAuth } from '#lib/atproto/index.js';
import { readsHere } from '#lib/server/publication.js';
import { listAllPublications, loadActor, loadInline } from '#lib/server/repo.js';
import { SETTINGS_WRITE } from '#lib/site.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	if (!locals.did) redirect(303, '/');
	const actor = await loadActor(locals.did).catch(() => undefined);
	const [publications, inline, canSave] = await Promise.all([
		actor ? listAllPublications(actor).catch(() => []) : [],
		actor ? loadInline(actor) : ('readers' as const),
		getAuth()
			.api.can(SETTINGS_WRITE)
			.catch(() => false)
	]);
	return {
		pageTitle: 'Settings',
		readHere: readsHere({ locals, cookies }),
		/** Only an account with a publication made elsewhere has anything to decide. */
		elsewhere: publications.some((publication) => publication.url),
		inline,
		canSave
	};
};
