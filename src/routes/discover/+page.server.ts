import { hotPosts } from '#lib/server/discover.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const requested = Number(url.searchParams.get('page') ?? 1);
	const current = Number.isInteger(requested) && requested > 0 ? requested : 1;
	return {
		pageTitle: 'Discover',
		pageDescription: 'Recent recommended posts across the Atmosphere on atmo.blog.',
		page: current,
		...(await hotPosts({ locals, cookies }, current))
	};
};
