import { ATMO_BLOG_ORIGIN, documentPath, publicationPath } from '@atmo-dev/kit/articles-data';
import { getCDNImageBlobUrl, type CDNPreset } from '@svelte-atproto/oauth/bsky';

/** Records name this origin, wherever the app itself is running. */
export const SITE_URL = ATMO_BLOG_ORIGIN;
export const SITE_NAME = 'atmo.blog';
/** The site's own colors, which a publication shows in unless it chose others. */
export const SITE_PALETTE = { accent: 'teal', base: 'zinc' } as const;
/** The dev server's port; sign-in returns to it, so Vite must not pick another. */
export const DEV_PORT = 5540;

/**
 * standard.site's own permission set covers publications, documents, subscriptions and
 * recommendations. The app's own settings record and uploads are asked for separately.
 */
export const SETTINGS = 'blog.atmo.settings';
/** The account's settings record for this app. */
export const SETTINGS_SCOPE = `repo:${SETTINGS}`;
export const SETTINGS_WRITE = { type: 'repo', collection: SETTINGS, action: 'create' } as const;
export const loginScopes = [
	'atproto',
	'include:site.standard.authFull',
	SETTINGS_SCOPE,
	'blob:image/*'
];
/** Asked for only when the author first announces a post on Bluesky. */
export const BLUESKY_POST_SCOPE = 'include:app.bsky.authCreatePosts';
export const BLUESKY_POST = {
	type: 'repo',
	collection: 'app.bsky.feed.post',
	action: 'create'
} as const;
/** Everything the app may ask for; sign-in asks for `loginScopes`. */
export const scopes = [...loginScopes, BLUESKY_POST_SCOPE];

export const RECOMMEND = 'site.standard.graph.recommend';
export const SUBSCRIPTION = 'site.standard.graph.subscription';

/** Posts shown at a time on a publication's page. */
export const PAGE_SIZE = 20;

export const RKEY = /^[a-zA-Z0-9._~-]{1,512}$/;
export const AT_RECORD =
	/^at:\/\/(did:[a-z]+:[A-Za-z0-9._:%-]+)\/([a-zA-Z0-9.-]+)\/([A-Za-z0-9._~:-]+)$/;

export const profilePath = (actor: string) => `/profile/${actor}`;

/**
 * The one address of a post: its publication's address followed by its own path, as the records
 * of a post written here give them (`url` + `path`). Bluesky and other readers compare that as a
 * string to tell that the page is the record's, so it names the DID, never a handle.
 */
/**
 * Marks an arrival from a post's former short address (`?moved=1`). Until this release the
 * address below the publication answered with a permanent redirect to the short one, and
 * browsers keep such an answer for good. Sent back to that exact address they would go round
 * in a circle, so the former address leads to it with this mark: an address no browser can
 * have kept an answer for. The page takes the mark out of the address bar once it is shown.
 */
export const MOVED = 'moved';

export const postPath = (did: string, post: { publication: string; rkey: string }) =>
	`${publicationPath(did, post.publication)}${documentPath(post.rkey)}`;

const SIZES = {
	thumbnail: 'feed_thumbnail',
	full: 'feed_fullsize',
	icon: 'avatar_thumbnail'
} satisfies Record<string, CDNPreset>;

/**
 * Where an uploaded image loads from: Bluesky's image CDN, which serves any account's image
 * blobs resized and cached. `thumbnail` (up to 1000px on the long side) is for lists, cards
 * and most images in posts, `icon` (128px, square) for small icons, `full` (the original
 * size) for sharp screens.
 */
export function imageUrl(
	did: string,
	cid: string,
	size: keyof typeof SIZES = 'full',
	format: 'webp' | 'jpeg' = 'webp'
) {
	const url = getCDNImageBlobUrl({
		did,
		blob: { $type: 'blob', ref: { $link: cid } },
		preset: SIZES[size]
	});
	// The helper writes WebP addresses; link previews are safer with JPEG.
	return format === 'webp' ? url : url.replace(/@webp$/, `@${format}`);
}

/** The site a web address is on, without `www.`. */
export function hostOf(url: string): string {
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return '';
	}
}
