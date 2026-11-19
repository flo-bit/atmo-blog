import { error, text } from '@sveltejs/kit';
import { publicationUri } from '@atmo-dev/kit/articles-data';
import { getPublication, loadActor } from '#lib/server/repo.js';
import type { RequestHandler } from './$types';

/** Confirms that the publication record registered under this address was made here. */
export const GET: RequestHandler = async ({ params }) => {
	if (!params.did.startsWith('did:')) error(404, 'Not found');
	const actor = await loadActor(params.did);
	if (!(await getPublication(actor, params.rkey))) error(404, 'Not found');
	return text(publicationUri(actor.did, params.rkey), {
		headers: { 'cache-control': 'public, max-age=300' }
	});
};
