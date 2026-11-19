import { error } from '@sveltejs/kit';
import { loadPublicationView } from '#lib/server/publication.js';
import { getAnyPublication, loadActor } from '#lib/server/repo.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, cookies }) => {
	const actor = await loadActor(params.actor);
	const publication = await getAnyPublication(actor, params.rkey);
	if (!publication) error(404, 'Not found');
	const view = await loadPublicationView(actor, publication, { locals, cookies });
	return {
		pageTitle: publication.name,
		pageDescription: publication.description,
		// A publication made elsewhere has its own site; this page only refers to it.
		atTags: publication.url
			? { alternate: [view.uri], author: [`at://${actor.did}`] }
			: { canonical: [view.uri], author: [`at://${actor.did}`] },
		...view
	};
};
