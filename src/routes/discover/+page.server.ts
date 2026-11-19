import { recentPosts } from '#lib/server/discover.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const cursor = url.searchParams.get('cursor');
	return {
		pageTitle: 'Discover',
		...(await recentPosts(
			{ locals, cookies },
			cursor && cursor.length <= 1024 ? cursor : undefined
		))
	};
};
