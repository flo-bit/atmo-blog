import { hotPosts } from '#lib/server/discover.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const page = Number(url.searchParams.get('page') ?? 1);
	return {
		pageTitle: 'Discover',
		...(await hotPosts({ locals, cookies }, Number.isInteger(page) && page > 0 ? page : 1))
	};
};
