import type { LoginPermission } from '@atmo-dev/kit';
import BookOpen from '@sketchyicons/svelte/icons/book-open';
import MessageCircle from '@sketchyicons/svelte/icons/message-circle';
import { BLUESKY_POST_SCOPE, loginScopes } from './site.js';

/** What sign-in asks for. Posting to Bluesky can be left out, so it is checked before use. */
export const loginPermissions: readonly LoginPermission[] = [
	{
		id: 'blog',
		icon: BookOpen,
		label: 'Publications and posts',
		description: 'Write, edit and delete your blog, recommend posts and subscribe.',
		scopes: loginScopes.slice(1),
		required: true
	},
	{
		id: 'bluesky',
		icon: MessageCircle,
		label: 'Post to Bluesky',
		description: 'Share your blog posts or comment on others.',
		scopes: [BLUESKY_POST_SCOPE],
		defaultSelected: true
	}
];

/** The required permissions, plus posting to Bluesky when it was left selected. */
export function chosenScopes(selected: readonly string[] = []): string[] {
	return [...loginScopes, ...(selected.includes(BLUESKY_POST_SCOPE) ? [BLUESKY_POST_SCOPE] : [])];
}
