import type { Cookies } from '@sveltejs/kit';
import { publicationUri } from '@atmo-dev/kit/articles-data';
import { READ_HERE_COOKIE, showsInline, type ListedPost } from '../inline.js';
import { RECOMMEND, SUBSCRIPTION } from '../site.js';
import {
	listLinks,
	loadInline,
	publicationPosts,
	type Actor,
	type IndexedPublication,
	type Post
} from './repo.js';

type Viewer = { locals: Pick<App.Locals, 'did'>; cookies: Cookies };

/** Whether this viewer asked to read posts made elsewhere here. Only when signed in. */
export const readsHere = ({ locals, cookies }: Viewer) =>
	!!locals.did && cookies.get(READ_HERE_COOKIE) === '1';

/** Whether this account's posts made elsewhere are shown here to this viewer. */
export const inlineFor = async (actor: Actor, viewer: Viewer) =>
	showsInline(await loadInline(actor), readsHere(viewer));

/** Posts as a list shows them: those made elsewhere open here when that is allowed. */
export const listed = (posts: Post[], inline: boolean): ListedPost[] =>
	posts.map(({ readable, ...post }) => (inline && readable ? { ...post, here: true } : post));

/** What a publication's page shows this viewer. */
export async function loadPublicationView(
	actor: Actor,
	publication: IndexedPublication,
	viewer: Viewer
) {
	const uri = publicationUri(actor.did, publication.rkey);
	const { did } = viewer.locals;
	const account = did ? { did } : null;
	const [page, recommends, subscriptions, inline] = await Promise.all([
		publicationPosts(actor, publication),
		account ? listLinks(account, RECOMMEND, 'document').catch(() => undefined) : undefined,
		account
			? listLinks(account, SUBSCRIPTION, 'publication', uri).catch(() => undefined)
			: undefined,
		publication.url ? inlineFor(actor, viewer) : false
	]);
	const prefix = `at://${actor.did}/`;
	return {
		uri,
		publication,
		posts: listed(page.posts, inline),
		cursor: page.cursor,
		total: publication.count,
		/** The posts of this account the viewer recommends, as AT URIs. */
		recommended: [...(recommends?.keys() ?? [])].filter((item) => item.startsWith(prefix)),
		subscribed: !!subscriptions?.has(uri)
	};
}
