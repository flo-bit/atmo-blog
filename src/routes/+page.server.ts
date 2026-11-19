import { recentPosts } from '#lib/server/discover.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => ({
	pageDescription: 'A blog that belongs to you.',
	// The page stands without the index.
	posts: (await recentPosts({ locals, cookies }, undefined, 5).catch(() => undefined))?.posts ?? []
});
