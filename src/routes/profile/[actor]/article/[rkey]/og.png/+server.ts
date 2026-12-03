import { redirect } from '@sveltejs/kit';
import { formerAddress } from '#lib/server/address.js';
import type { RequestHandler } from './$types';

// Link previews made before the post moved below its publication still name this image.
export const GET: RequestHandler = async ({ params, url }) => {
	redirect(308, await formerAddress(params, url, '/og.png'));
};
