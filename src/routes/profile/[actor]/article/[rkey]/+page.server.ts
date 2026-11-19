import { error, redirect } from '@sveltejs/kit';
import {
	DOCUMENT_COLLECTION as DOCUMENT,
	articleSummary,
	autoDescription,
	documentPublication,
	documentUri,
	parseArticle,
	parseArticleText,
	parseExternalDocument,
	publicationUri,
	type ArticleSummary
} from '@atmo-dev/kit/articles-data';
import type { RichTextDocument } from '@atmo-dev/kit/richtext';
import { externalBody, type ExternalBody } from '#lib/server/external.js';
import { highlightCode } from '#lib/server/highlight.js';
import { renderMath } from '#lib/server/math.js';
import { inlineFor } from '#lib/server/publication.js';
import { getIndexed } from '#lib/server/contrail/records.js';
import { getAnyPublication, listLinks, loadActor } from '#lib/server/repo.js';
import { RECOMMEND } from '#lib/site.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, cookies, setHeaders }) => {
	const actor = await loadActor(params.actor);
	const uri = documentUri(actor.did, params.rkey);
	const author = `at://${actor.did}`;
	const indexed = await getIndexed(actor.did, DOCUMENT, params.rkey);
	const record = indexed?.value;
	const key = documentPublication(actor.did, record);
	const publication = key ? await getAnyPublication(actor, key) : null;
	if (!publication) error(404, 'Not found');

	let page: {
		article: ArticleSummary;
		subtitle?: string;
		atTags: App.PageData['atTags'];
		/** A post written here: its text, with what was rendered for it on the server. */
		content?: RichTextDocument;
		code: Record<string, string>;
		math: Record<string, string>;
		images: string[];
		/** A post made elsewhere, shown here. */
		external?: Pick<ExternalBody, 'document' | 'incomplete'>;
	};

	if (publication.url) {
		// Made elsewhere: read on its own site, unless its author and this reader allow it here.
		const post = parseExternalDocument(params.rkey, record, publication);
		if (!post?.url) error(404, 'Not found');
		setHeaders({ 'cache-control': 'private, no-store' });
		const body =
			(await inlineFor(actor, { locals, cookies })) &&
			externalBody(record, actor.did, post.description);
		if (!body) redirect(307, post.url, { external: true });
		page = {
			article: post,
			subtitle: post.description,
			// Its own site is where it lives; this page only shows it.
			atTags: { alternate: [uri], author: [author] },
			code: body.code,
			math: body.math,
			images: [],
			external: { document: body.document, incomplete: body.incomplete }
		};
	} else {
		const article = parseArticle(actor.did, params.rkey, record);
		if (!article) error(404, 'Not found');
		const content = parseArticleText(article.text);
		page = {
			article: articleSummary(article),
			// A description the author wrote, not the opening of the text repeated.
			subtitle:
				article.description && article.description !== autoDescription(content)
					? article.description
					: undefined,
			atTags: {
				canonical: [uri],
				alternate: [publicationUri(actor.did, publication.rkey)],
				author: [author]
			},
			content,
			code: highlightCode(content),
			math: renderMath(content),
			// Only images the record holds are loaded from the author's account.
			images: article.images.map((image) => image.ref.$link)
		};
	}

	return {
		pageTitle: page.article.title,
		pageDescription: page.article.description,
		uri,
		publication,
		recommended: locals.did
			? (await listLinks({ did: locals.did }, RECOMMEND, 'document', uri)).has(uri)
			: false,
		recommendCount: indexed?.counts?.recommend ?? 0,
		...page
	};
};
