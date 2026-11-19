import { redirect } from '@sveltejs/kit';
import { articlePath } from '@atmo-dev/kit/articles-data';
import type { RequestHandler } from './$types';

/**
 * The address a post has according to its record: its publication's address followed by its
 * own path. The post itself is shown at a shorter one.
 */
export const GET: RequestHandler = ({ params }) => {
	redirect(308, articlePath(params.actor, params.doc));
};
