import { loadPublicationView } from '#lib/server/publication.js';
import { listAllPublications, loadActor } from '#lib/server/repo.js';
import { listedOnProfile } from '#lib/profile.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, cookies }) => {
	const actor = await loadActor(params.actor);
	const publications = (await listAllPublications(actor)).filter(listedOnProfile);
	const atTags = { me: [`at://${actor.did}`] };
	// An only publication is the profile.
	if (publications.length === 1) {
		const [publication] = publications;
		return {
			pageTitle: publication.name,
			pageDescription: publication.description,
			atTags,
			only: await loadPublicationView(actor, publication, { locals, cookies })
		};
	}
	return {
		pageTitle: actor.handle,
		pageDescription: publications.length
			? `${publications.length} ${publications.length === 1 ? 'blog' : 'blogs'} by @${actor.handle} on atmo.blog.`
			: `@${actor.handle} on atmo.blog.`,
		atTags,
		publications
	};
};
