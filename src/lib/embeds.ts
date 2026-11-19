import { dev } from '$app/env';
import { defaultLinkEmbeds, type LinkEmbedDefinition } from '@atmo-dev/kit';
import { articleLinkEmbed } from '@atmo-dev/kit/articles';
import { eventLinkEmbed } from '@atmo-dev/kit/events';
import { loadEvent, loadLinkedArticle } from './blog.remote.js';
import { DEV_PORT, SITE_URL, blobPath } from './site.js';

/** Links shown as what they point to: posts here, events on atmo.rsvp, then the kit's own. */
export const linkEmbeds: readonly LinkEmbedDefinition[] = [
	articleLinkEmbed({
		loadArticle: (actor, rkey) => loadLinkedArticle({ actor, rkey }),
		// Also links copied from the address bar while developing.
		origins: dev ? [SITE_URL, `http://127.0.0.1:${DEV_PORT}`] : [SITE_URL],
		local: true,
		cover: blobPath
	}),
	eventLinkEmbed({
		loadEvent: async (actor, rkey) => {
			const event = await loadEvent({ actor, rkey });
			if (!event) throw new Error('No such event');
			return event as never;
		}
	}),
	...defaultLinkEmbeds
];
