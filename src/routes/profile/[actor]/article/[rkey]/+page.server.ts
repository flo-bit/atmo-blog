import { dev, version } from '$app/env';
import { error, redirect } from '@sveltejs/kit';
import {
	DOCUMENT_COLLECTION as DOCUMENT,
	articlePath,
	articleSummary,
	autoDescription,
	documentPublication,
	documentUri,
	parseArticle,
	parseExternalDocument,
	publicationUri,
	type ArticleSummary
} from '@atmo-dev/kit/articles-data';
import { loadLinkEmbedData, type LinkEmbedData } from '@atmo-dev/kit';
import type { RichTextDocument } from '@atmo-dev/kit/richtext';
import { linkEmbeds } from '#lib/embeds.js';
import { extractSelfLabels, shouldExcludeFromPublicFeeds } from '#lib/moderation.js';
import { externalBody, type ExternalBody } from '#lib/server/external.js';
import { renderArticle } from '#lib/server/rendered.js';
import { inlineFor } from '#lib/server/publication.js';
import { getIndexed } from '#lib/server/contrail/records.js';
import { getAnyPublication, listLinks, loadActor } from '#lib/server/repo.js';
import { RECOMMEND, imageUrl } from '#lib/site.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, cookies, setHeaders, fetch, url }) => {
	const actor = await loadActor(params.actor);
	const uri = documentUri(actor.did, params.rkey);
	const author = `at://${actor.did}`;
	const indexed = await getIndexed(actor.did, DOCUMENT, params.rkey);
	const record = indexed?.value;
	const key = documentPublication(actor.did, record);
	const publication = key ? await getAnyPublication(actor, key) : null;
	if (!publication) error(404, 'Not found');

	const recordLabels = extractSelfLabels(record);
	const labelGated = shouldExcludeFromPublicFeeds(recordLabels, publication.labels);
	// Start the viewer's recommendation lookup in parallel with article rendering and embeds.
	const recommendedPromise = locals.did
		? listLinks({ did: locals.did }, RECOMMEND, 'document', uri)
				.then((links) => links.has(uri))
				.catch(() => false)
		: Promise.resolve(false);

	let page: {
		article: ArticleSummary;
		subtitle?: string;
		atTags: App.PageData['atTags'];
		/** A post written here: its text, with what was rendered for it on the server. */
		content?: RichTextDocument;
		code: Record<string, string>;
		math: Record<string, string>;
		/** What the links shown as embeds show, so that they are part of the page. */
		embedData?: LinkEmbedData;
		images: string[];
		/** A post made elsewhere, shown here. */
		external?: Pick<ExternalBody, 'document' | 'incomplete'>;
		/** The image of its link preview. */
		ogImage?: string;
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
			// No card is made for a post that lives elsewhere, nor for labeled posts.
			ogImage:
				!labelGated && post.cover ? imageUrl(actor.did, post.cover, 'full', 'jpeg') : undefined,
			external: { document: body.document, incomplete: body.incomplete }
		};
	} else {
		const article = parseArticle(actor.did, params.rkey, record);
		if (!article) error(404, 'Not found');
		// Kept per version of the post and of the app; while developing it is rendered every
		// time, so that changes show.
		const { content, code, math } = await renderArticle(
			article.text,
			!dev && indexed?.cid ? `${version}/${uri}@${indexed.cid}` : undefined
		);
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
			code,
			math,
			embedData: await loadLinkEmbedData(content, linkEmbeds, { fetch }),
			// Only images the record holds are loaded from the author's account.
			images: article.images.map((image) => image.ref.$link),
			// The handle, as in the address being shared; the card is the same under either.
			ogImage: labelGated
				? undefined
				: `${url.origin}${articlePath(actor.handle, params.rkey)}/og.png`
		};
	}

	return {
		pageTitle: page.article.title,
		pageDescription: page.article.description,
		ogType: 'article' as const,
		uri,
		publication,
		recordLabels,
		recommended: await recommendedPromise,
		recommendCount: indexed?.counts?.recommend ?? 0,
		...page
	};
};
