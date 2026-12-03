import { redirect } from '@sveltejs/kit';
import { formerAddress } from '#lib/server/address.js';
import type { PageServerLoad } from './$types';

// The former address of a post. It is read below its publication now. Marked, so that a
// browser which kept the opposite redirect from before does not go round in a circle.
export const load: PageServerLoad = async ({ params, url }) => {
	redirect(308, await formerAddress(params, url, '', { mark: true }));
};
