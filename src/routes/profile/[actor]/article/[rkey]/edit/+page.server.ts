import { error, redirect } from '@sveltejs/kit';
import { articlePath, autoDescription, parseArticleText } from '@atmo-dev/kit/articles-data';
import { getArticle, getPublication, loadActor } from '#lib/server/repo.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const actor = await loadActor(params.actor);
	if (locals.did !== actor.did) redirect(303, articlePath(params.actor, params.rkey));
	const article = await getArticle(actor, params.rkey);
	const publication = article && (await getPublication(actor, article.publication));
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
