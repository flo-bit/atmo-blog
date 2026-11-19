import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	if (!locals.did) redirect(303, '/');
	return { pageTitle: 'New publication', write: url.searchParams.get('then') === 'write' };
};
