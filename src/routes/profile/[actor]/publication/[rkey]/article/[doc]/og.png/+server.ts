import { env, waitUntil } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { render } from 'svelte/server';
import {
	DOCUMENT_COLLECTION as DOCUMENT,
	documentPublication,
	parseArticle
} from '@atmo-dev/kit/articles-data';
import { extractSelfLabels, shouldExcludeFromPublicFeeds } from '#lib/moderation.js';
import { getIndexed } from '#lib/server/contrail/records.js';
import { imageVersion, serveOgImage } from '#lib/server/og/cache.js';
import { IMAGE_PLACEHOLDERS, withOgRenderer } from '#lib/server/og/takumi.js';
import { loadThumbnail } from '#lib/server/og/thumbnail.js';
import { getAnyPublication, loadActor, loadProfile } from '#lib/server/repo.js';
import { onlyAt } from '#lib/server/address.js';
import { imageUrl, postPath } from '#lib/site.js';
import ArticleOgImage from './ArticleOgImage.svelte';
import type { RequestHandler } from './$types';

const CARD = { width: 1200, height: 630 };

// The link preview of a post written here: its title, publication and author, with its cover.
export const GET: RequestHandler = async ({ params, request, url, fetch: localFetch }) => {
	const actor = await loadActor(params.actor);
	const record = (await getIndexed(actor.did, DOCUMENT, params.doc))?.value;
	const key = documentPublication(actor.did, record);
	// One address for the image too: a second one would be a second copy in every cache.
	if (key) onlyAt(url, `${postPath(actor.did, { publication: key, rkey: params.doc })}/og.png`);
	const publication = key ? await getAnyPublication(actor, key) : null;
	// A post made elsewhere has its own site's preview.
	const article = publication && !publication.url && parseArticle(actor.did, params.doc, record);
	if (!publication || !article) error(404, 'Not found');

	const fallback = async () => {
		// Use asset-first delivery, never recurse through this renderer.
		// Do not forward the post's conditional headers to the static asset.
		const assetRequest = new Request(new URL('/og.png', request.url), {
			method: request.method === 'HEAD' ? 'HEAD' : 'GET'
		});
		const asset = env.ASSETS
			? await env.ASSETS.fetch(assetRequest)
			: await localFetch(assetRequest);
		if (!asset.ok) error(503, 'Preview temporarily unavailable');
		const headers = new Headers(asset.headers);
		// A fallback must never validate as the post's image, nor linger for an
		// hour after the budget resets or a concurrent generation finishes.
		headers.delete('etag');
		headers.delete('last-modified');
		headers.set('Cache-Control', 'public, max-age=60, s-maxage=60');
		headers.set('X-OG-Fallback', '1');
		return new Response(asset.body, { status: 200, headers });
	};

	// Fail closed to the short-lived static preview on a transient profile lookup error
	// instead of caching a handle-only card for 90 days and spending generation quota.
	let profile;
	try {
		profile = await loadProfile(actor, { strict: true });
	} catch (cause) {
		console.error('[og] profile lookup failed; using static preview', cause);
		return fallback();
	}

	// Never bake moderated/adult/graphic covers or titles into public link preview cards.
	if (shouldExcludeFromPublicFeeds(extractSelfLabels(record), publication.labels, profile.labels)) {
		return fallback();
	}

	const content = {
		title: article.title.slice(0, 280),
		publication: publication.name.slice(0, 120),
		author: (profile.displayName || profile.handle).slice(0, 120)
	};
	const cover = article.cover;
	const { key: imageKey, etag } = await imageVersion(actor.did, params.doc, { ...content, cover });
	return serveOgImage({
		env,
		key: imageKey,
		etag,
		request,
		createdAt: article.publishedAt,
		waitUntil,
		fallback,
		render: async () => {
			// JPEG keeps Takumi's fast path. The blurred backdrop only needs the 128px preset.
			const photo = cover
				? await Promise.all([
						loadThumbnail(imageUrl(actor.did, cover, 'thumbnail', 'jpeg')),
						loadThumbnail(imageUrl(actor.did, cover, 'icon', 'jpeg')).catch(() => null)
					])
				: null;
			const png = await withOgRenderer((renderer) => {
				const { body } = render(ArticleOgImage, {
					props: {
						...content,
						cover: photo
							? { image: IMAGE_PLACEHOLDERS.card, background: IMAGE_PLACEHOLDERS.background }
							: undefined
					}
				});
				return renderer.renderHtml(
					body,
					CARD,
					photo
						? {
								[IMAGE_PLACEHOLDERS.card]: photo[0],
								[IMAGE_PLACEHOLDERS.background]: photo[1] ?? photo[0]
							}
						: {}
				);
			});
			// Rendering and persistence finish BEFORE we serve the response or
			// release the global generation lease.
			return png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer;
		}
	});
};

// SvelteKit's automatic HEAD would call GET and render a PNG on a cache miss.
export const HEAD: RequestHandler = GET;
