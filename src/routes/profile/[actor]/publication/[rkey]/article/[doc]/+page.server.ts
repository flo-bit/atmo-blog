import { dev, version } from '$app/env';
import { error, redirect } from '@sveltejs/kit';
import {
	DOCUMENT_COLLECTION as DOCUMENT,
	articleSummary,
	documentPublication,
	documentUri,
	parseArticle,
	lead,
	parseExternalDocument,
	plainText,
	publicationUri,
	type ArticleSummary
} from '@atmo-dev/kit/articles-data';
import { loadLinkEmbedData, type LinkEmbedData } from '@atmo-dev/kit';
import type { RichTextDocument } from '@atmo-dev/kit/richtext';
import { repeatsText } from '#lib/description.js';
import { linkEmbeds } from '#lib/embeds.js';
import { extractSelfLabels, shouldExcludeFromPublicFeeds } from '#lib/moderation.js';
import { externalBody, type ExternalBody } from '#lib/server/external.js';
import { renderArticle } from '#lib/server/rendered.js';
import { cachedImageSizes } from '#lib/server/measure.js';
import type { Dimensions } from '#lib/sized.js';
import { inlineFor } from '#lib/server/publication.js';
import { getIndexed } from '#lib/server/contrail/records.js';
import { ownCopy } from '#lib/server/own.js';
import { getAnyPublication, listLinks, loadActor } from '#lib/server/repo.js';
import { onlyAt } from '#lib/server/address.js';
import { RECOMMEND, SITE_URL, imageUrl, postPath } from '#lib/site.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, cookies, setHeaders, fetch, url }) => {
	const actor = await loadActor(params.actor);
	const uri = documentUri(actor.did, params.doc);
	const author = `at://${actor.did}`;
	const indexed = await ownCopy(
		actor,
		params.doc,
		await getIndexed(actor.did, DOCUMENT, params.doc),
		locals.did === actor.did
	);
	const record = indexed?.value;
	const key = documentPublication(actor.did, record);
	if (!key) error(404, 'Not found');
	// Its one address: the DID and the publication it is in, whatever was asked for.
	const path = postPath(actor.did, { publication: key, rkey: params.doc });
	onlyAt(url, path);
	const publication = await getAnyPublication(actor, key);
	if (!publication) error(404, 'Not found');

	const recordLabels = extractSelfLabels(record);
	const labelGated = shouldExcludeFromPublicFeeds(recordLabels, publication.labels);
	// Start the viewer's recommendation lookup in parallel with article rendering and embeds.
	const recommendedPromise = locals.did
		? listLinks({ did: locals.did }, RECOMMEND, 'document', uri)
				.then((links) => links.has(uri))
				.catch(() => false)
		: Promise.resolve(false);

	// Sizes the record does not give are measured once per version of the post.
	const sizesKey = indexed?.cid ? `${uri}@${indexed.cid}` : undefined;
	const measure = (cids: (string | undefined)[]) =>
		cachedImageSizes(
			sizesKey,
			actor.did,
			cids.filter((cid): cid is string => !!cid)
		).catch(() => ({}));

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
		/** The size of its images, by CID (or address), so that their space is kept. */
		sizes: Record<string, Dimensions>;
		/** A post made elsewhere, shown here. */
		external?: Pick<ExternalBody, 'document' | 'incomplete' | 'lead'>;
		/** The image of its link preview. */
		ogImage?: string;
		/** A post written here: its address, as link previews and search engines are to name it. */
		canonical?: string;
	};

	if (publication.url) {
		// Made elsewhere: read on its own site, unless its author and this reader allow it here.
		const post = parseExternalDocument(params.doc, record, publication);
		if (!post?.url) error(404, 'Not found');
		setHeaders({ 'cache-control': 'private, no-store' });
		const body =
			(await inlineFor(actor, { locals, cookies })) &&
			externalBody(record, actor.did, post.description);
		if (!body) redirect(307, post.url, { external: true });
		const measured = await measure([post.cover, ...body.unsized]);
		page = {
			article: post,
			// Not shown when it only repeats the start of the text; meta tags keep it.
			subtitle: repeatsText(post.description, [body.text]) ? undefined : post.description,
			// Its own site is where it lives; this page only shows it.
			atTags: { alternate: [uri], author: [author] },
			code: body.code,
			math: body.math,
			images: [],
			// A measured size is real pixels; the record's may be proportions only.
			sizes: { ...body.sizes, ...measured },
			// No card is made for a post that lives elsewhere, nor for labeled posts.
			ogImage:
				!labelGated && post.cover ? imageUrl(actor.did, post.cover, 'full', 'jpeg') : undefined,
			external: { document: body.document, incomplete: body.incomplete, lead: body.lead }
		};
	} else {
		const article = parseArticle(actor.did, params.doc, record);
		if (!article) error(404, 'Not found');
		const images = article.images.map((image) => image.ref.$link);
		// Kept per version of the post and of the app; while developing it is rendered every
		// time, so that changes show.
		const [{ content, code, math }, sizes] = await Promise.all([
			renderArticle(
				article.text,
				!dev && indexed?.cid ? `${version}/${uri}@${indexed.cid}` : undefined
			),
			measure([article.cover, ...images])
		]);
		page = {
			article: articleSummary(article),
			// A description the author wrote, not the opening of the text repeated.
			subtitle: repeatsText(article.description, [lead(content), plainText(content)])
				? undefined
				: article.description || undefined,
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
			images,
			sizes,
			// From the site's one origin, so that the strings are exact wherever this runs.
			ogImage: labelGated ? undefined : `${SITE_URL}${path}/og.png`,
			canonical: `${SITE_URL}${path}`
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
