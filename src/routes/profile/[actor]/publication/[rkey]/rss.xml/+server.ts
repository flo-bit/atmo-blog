import { error } from '@sveltejs/kit';
import { documentUri, publicationPath } from '@atmo-dev/kit/articles-data';
import { evaluateModeration } from '#lib/moderation.js';
import { buildPublicationRss } from '#lib/server/feeds.js';
import { getAnyPublication, loadActor, loadProfile, publicationPosts } from '#lib/server/repo.js';
import { postPath } from '#lib/site.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, url }) => {
	const actor = await loadActor(params.actor);
	const [publication, profile] = await Promise.all([
		getAnyPublication(actor, params.rkey),
		loadProfile(actor)
	]);
	if (!publication) error(404, 'Not found');
	if (evaluateModeration(publication.labels, profile.labels).action === 'hide') {
		error(404, 'Not found');
	}

	const { posts } = await publicationPosts(actor, publication);
	const origin = url.origin;
	const pubUrl = publication.url ?? `${origin}${publicationPath(actor.handle, publication.rkey)}`;
	const feedUrl = `${origin}${publicationPath(actor.handle, publication.rkey)}/rss.xml`;
	const author = profile.displayName
		? `${profile.displayName} (@${actor.handle})`
		: `@${actor.handle}`;

	const xml = buildPublicationRss({
		title: publication.name,
		link: pubUrl,
		feedUrl,
		description: publication.description,
		items: posts
			.filter((post) => evaluateModeration(post.labels).action !== 'hide')
			.map((post) => {
				const link = post.url ?? `${origin}${postPath(actor.did, post)}`;
				return {
					title: post.title,
					link,
					// The record's own name: it stays when an address or a handle changes.
					guid: documentUri(actor.did, post.rkey),
					isPermaLink: false,
					publishedAt: post.publishedAt,
					description: post.description,
					author
				};
			})
	});

	return new Response(xml, {
		headers: {
			'content-type': 'application/rss+xml; charset=utf-8',
			'cache-control': 'public, max-age=300'
		}
	});
};
