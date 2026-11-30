import { error, redirect } from '@sveltejs/kit';
import { getAnyPublication, getSourceRecord, loadActor } from '#lib/server/repo.js';
import {
	PUBLICATION_COLLECTION as PUBLICATION,
	parsePublication,
	publicationPath
} from '@atmo-dev/kit/articles-data';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const actor = await loadActor(params.actor);
	if (locals.did !== actor.did) redirect(303, publicationPath(params.actor, params.rkey));
	const [sourceRecord, indexed] = await Promise.all([
		// From the account itself: the index can be behind, and what is opened here is saved back.
		getSourceRecord(actor, PUBLICATION, params.rkey),
		getAnyPublication(actor, params.rkey).catch(() => null)
	]);
	const publication = parsePublication(actor.did, params.rkey, sourceRecord);
	if (!publication) error(404, 'Not found');
	const preferences =
		sourceRecord && typeof sourceRecord === 'object'
			? (sourceRecord as { preferences?: { showInDiscover?: unknown } }).preferences
			: undefined;
	return {
		pageTitle: `Edit ${publication.name}`,
		publication,
		showInDiscover: preferences?.showInDiscover !== false,
		posts: indexed?.count ?? 0
	};
};
