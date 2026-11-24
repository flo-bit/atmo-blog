import { error, redirect } from '@sveltejs/kit';
import { getSourceRecord, listArticles, loadActor } from '#lib/server/repo.js';
import {
	PUBLICATION_COLLECTION as PUBLICATION,
	parsePublication,
	publicationPath
} from '@atmo-dev/kit/articles-data';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const actor = await loadActor(params.actor);
	if (locals.did !== actor.did) redirect(303, publicationPath(params.actor, params.rkey));
	const [publication, articles] = await Promise.all([
		// From the account itself: the index can be behind, and what is opened here is saved back.
		getSourceRecord(actor, PUBLICATION, params.rkey).then((record) =>
			parsePublication(actor.did, params.rkey, record)
		),
		listArticles(actor)
	]);
	if (!publication) error(404, 'Not found');
	return {
		pageTitle: `Edit ${publication.name}`,
		publication,
		posts: articles.filter((article) => article.publication === publication.rkey).length
	};
};
