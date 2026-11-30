import type { ArticleSummary } from '@atmo-dev/kit/articles-data';
import { safeHttpUrl, safeLinkHref } from '@atmo-dev/kit/urls';

/**
 * An author's say over their posts in publications made elsewhere: shown here for readers
 * who chose that, never, or for everyone. `inline` in their `blog.atmo.settings` record.
 */
export const INLINE = ['readers', 'here', 'all'] as const;
export type Inline = (typeof INLINE)[number];

export const parseInline = (value: unknown): Inline =>
	value === 'here' || value === 'all' ? value : 'readers';

/** Whether an author's posts made elsewhere are shown here, to a reader who did or did not ask. */
export const showsInline = (author: Inline, reader: boolean) =>
	author === 'all' || (author === 'readers' && reader);

/** The reader's choice, kept in this browser. */
export const READ_HERE_COOKIE = 'read-here';

/** A post as listed. `here`: made elsewhere, and opened on this site for this viewer. */
export type ListedPost = ArticleSummary & { here?: boolean; labels?: string[] };

/** Where a listed post opens: its own site, unless it is shown here. */
export const opensElsewhere = (post: ListedPost) => !!post.url && !post.here;

/**
 * Resolves a link inside a post made elsewhere: hash fragments stay on the page, relative
 * paths resolve against the post's original address rather than this site, and non-HTTP(S)
 * schemes are dropped.
 */
export function resolveExternalHref(
	href: string | undefined,
	baseUrl?: string
): string | undefined {
	if (!href) return undefined;
	const trimmed = href.trim();
	if (!trimmed) return undefined;
	if (trimmed.startsWith('#')) return safeLinkHref(trimmed);
	if (baseUrl && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
		try {
			return safeHttpUrl(new URL(trimmed, baseUrl).href);
		} catch {
			return undefined;
		}
	}
	return safeHttpUrl(trimmed);
}
