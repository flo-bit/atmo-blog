import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, url, parent }) => {
	if (!locals.did) redirect(303, '/');
	if (params.id !== 'new') return { pageTitle: 'Draft', publication: null };
	const { publications } = await parent();
	const wanted = url.searchParams.get('publication');
	const publication = publications.find((item) => item.rkey === wanted) ?? publications[0];
	if (!publication) redirect(303, '/publication/new?then=write');
	return { pageTitle: 'New post', publication };
};
