import { error, redirect } from '@sveltejs/kit';
import {
	DOCUMENT_COLLECTION as DOCUMENT,
	PUBLICATION_COLLECTION as PUBLICATION,
	articlePath,
	autoDescription,
	parseArticle,
	parseArticleText,
	parsePublication
} from '@atmo-dev/kit/articles-data';
import { getSourceRecord, loadActor } from '#lib/server/repo.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const actor = await loadActor(params.actor);
	if (locals.did !== actor.did) redirect(303, articlePath(params.actor, params.rkey));
	// From the account itself: the index can be behind, and what is opened here is saved back.
	const article = parseArticle(
		actor.did,
		params.rkey,
		await getSourceRecord(actor, DOCUMENT, params.rkey)
	);
	const publication =
		article &&
		parsePublication(
			actor.did,
			article.publication,
			await getSourceRecord(actor, PUBLICATION, article.publication)
		);
	if (!article || !publication) error(404, 'Not found');
	const auto = autoDescription(parseArticleText(article.text));
	return {
		pageTitle: `Edit ${article.title}`,
		article: {
			rkey: article.rkey,
			title: article.title,
			text: article.text,
			cover: article.cover,
			// Only a description the author wrote; the automatic one follows the text.
			description: article.description === auto ? '' : (article.description ?? '')
		},
		publication
	};
};
