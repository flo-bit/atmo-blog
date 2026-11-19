import { error, redirect } from '@sveltejs/kit';
import { getPublication, listArticles, loadActor } from '#lib/server/repo.js';
import { publicationPath } from '@atmo-dev/kit/articles-data';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const actor = await loadActor(params.actor);
	if (locals.did !== actor.did) redirect(303, publicationPath(params.actor, params.rkey));
	const [publication, articles] = await Promise.all([
		getPublication(actor, params.rkey),
		listArticles(actor)
	]);
	if (!publication) error(404, 'Not found');
	return {
		pageTitle: `Edit ${publication.name}`,
		publication,
		posts: articles.filter((article) => article.publication === publication.rkey).length
	};
};
