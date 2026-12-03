import { error, redirect } from '@sveltejs/kit';
import {
	DOCUMENT_COLLECTION as DOCUMENT,
	PUBLICATION_COLLECTION as PUBLICATION,
	autoDescription,
	parseArticle,
	parseArticleText,
	parsePublication
} from '@atmo-dev/kit/articles-data';
import { onlyAt } from '#lib/server/address.js';
import { getSourceRecord, loadActor } from '#lib/server/repo.js';
import { postPath } from '#lib/site.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, url }) => {
	const actor = await loadActor(params.actor);
	if (locals.did !== actor.did)
		redirect(303, postPath(actor.did, { publication: params.rkey, rkey: params.doc }));
	// From the account itself: the index can be behind, and what is opened here is saved back.
	const article = parseArticle(
		actor.did,
		params.doc,
		await getSourceRecord(actor, DOCUMENT, params.doc)
	);
	if (article) onlyAt(url, `${postPath(actor.did, article)}/edit`);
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
