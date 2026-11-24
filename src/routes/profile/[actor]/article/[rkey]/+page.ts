import { preloadLinkEmbeds } from '@atmo-dev/kit';
import { linkEmbeds } from '#lib/embeds.js';
import type { PageLoad } from './$types';

// The embeds' components are there before the page is drawn, on the server and in the browser.
export const load: PageLoad = async ({ data }) => {
	await preloadLinkEmbeds(data.content, linkEmbeds);
	return data;
};
