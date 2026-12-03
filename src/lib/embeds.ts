import { dev } from '$app/env';
import { defaultLinkEmbeds, type LinkEmbedDefinition } from '@atmo-dev/kit';
import { articleLinkEmbed } from '@atmo-dev/kit/articles';
import { eventLinkEmbed } from '@atmo-dev/kit/events/card';
import { createTileHost, tileLinkEmbed } from '@atmo-dev/kit/tiles';
import { loadEvent, loadLinkedArticle, loadTile } from './blog.remote.js';
import { DEV_PORT, SITE_URL, profilePath } from './site.js';

/** The one loader of mini-apps for the whole app. Stop them all on navigation. */
export const tileHost = createTileHost({ loadDomain: 'load.webtil.es', maxRunning: 2 });

/** The app's bars a mini-app in place has to leave room for. */
export type Bars = {
	/** Height of the bars on screen together, in pixels (on a phone, the bar at the bottom). */
	chrome: number;
	/** Height of what stays at the top of the window. Nothing does here. */
	top: number;
};

/**
 * A mini-app's at-URI on its own line (`at://<did>/ing.dasl.masl/<rkey>`): its card, played
 * after a click. The card comes from the server, which also decides whether it may be played.
 */
export const tileEmbed = (bars: Bars = { chrome: 0, top: 0 }) =>
	tileLinkEmbed({
		host: tileHost,
		loadCard: (pointer) => loadTile({ uri: pointer.uri }),
		authorHref: (did, handle) => profilePath(handle ?? did),
		chrome: bars.chrome,
		top: bars.top
	});

const lists = new Map<string, readonly LinkEmbedDefinition[]>();

/**
 * Links shown as what they point to: mini-apps, posts here, events on atmo.rsvp, then the
 * kit's own. The same list for the same bars, so that embeds on screen are not made anew.
 */
export function embedsFor(bars: Bars = { chrome: 0, top: 0 }): readonly LinkEmbedDefinition[] {
	const key = `${bars.chrome}/${bars.top}`;
	let list = lists.get(key);
	if (!list) lists.set(key, (list = makeEmbeds(bars)));
	return list;
}

const makeEmbeds = (bars: Bars): readonly LinkEmbedDefinition[] => [
	tileEmbed(bars),
	{
		// Matches a post's address and its former short one (Kit's `parseArticleLink`).
		...articleLinkEmbed({
			loadArticle: (actor, rkey) => loadLinkedArticle({ actor, rkey }),
			// Also links copied from the address bar while developing.
			origins: dev ? [SITE_URL, `http://127.0.0.1:${DEV_PORT}`] : [SITE_URL],
			local: true
		}),
		// The app's card: it links to the post's one address, which Kit's does not know.
		load: () => import('./components/ArticleLinkEmbed.svelte')
	},
	eventLinkEmbed({
		loadEvent: async (actor, rkey) => {
			const event = await loadEvent({ actor, rkey });
			if (!event) throw new Error('No such event');
			return event as never;
		}
	}),
	...defaultLinkEmbeds
];

/** For the server and for loading the embeds' components; the page sets its own bars. */
export const linkEmbeds = embedsFor();
