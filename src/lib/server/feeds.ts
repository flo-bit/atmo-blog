/** Pure XML builders for RSS 2.0 feeds and sitemaps. */

/** Escapes XML special characters and strips control characters disallowed in XML 1.0. */
export function escapeXml(value: string): string {
	let cleaned = '';
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (
			code === 0x09 ||
			code === 0x0a ||
			code === 0x0d ||
			(code >= 0x20 && code <= 0xd7ff) ||
			(code >= 0xe000 && code <= 0xfffd)
		) {
			cleaned += value[i];
		}
	}
	return cleaned
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

export type RssItem = {
	title: string;
	link: string;
	guid: string;
	/** Whether the guid is the item's address. Not for an identifier that only names it. */
	isPermaLink?: boolean;
	publishedAt: string;
	description?: string;
	author?: string;
};

export function buildPublicationRss(input: {
	title: string;
	link: string;
	feedUrl: string;
	description?: string;
	items: readonly RssItem[];
}): string {
	const lastDate = input.items
		.map((item) => Date.parse(item.publishedAt))
		.filter((ms) => Number.isFinite(ms))
		.sort((a, b) => b - a)[0];

	const lines = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
		'<channel>',
		`  <title>${escapeXml(input.title)}</title>`,
		`  <link>${escapeXml(input.link)}</link>`,
		`  <atom:link href="${escapeXml(input.feedUrl)}" rel="self" type="application/rss+xml" />`,
		`  <description>${escapeXml(input.description || input.title)}</description>`
	];
	if (lastDate !== undefined) {
		lines.push(`  <lastBuildDate>${new Date(lastDate).toUTCString()}</lastBuildDate>`);
	}
	for (const item of input.items) {
		const ms = Date.parse(item.publishedAt);
		lines.push('  <item>');
		lines.push(`    <title>${escapeXml(item.title)}</title>`);
		lines.push(`    <link>${escapeXml(item.link)}</link>`);
		lines.push(
			`    <guid isPermaLink="${item.isPermaLink === false ? 'false' : 'true'}">${escapeXml(item.guid)}</guid>`
		);
		if (Number.isFinite(ms)) lines.push(`    <pubDate>${new Date(ms).toUTCString()}</pubDate>`);
		if (item.description)
			lines.push(`    <description>${escapeXml(item.description)}</description>`);
		if (item.author) lines.push(`    <author>${escapeXml(item.author)}</author>`);
		lines.push('  </item>');
	}
	lines.push('</channel>', '</rss>', '');
	return lines.join('\n');
}

export type SitemapEntry = {
	loc: string;
	lastmod?: string;
};

export function buildSitemapXml(entries: readonly SitemapEntry[]): string {
	const lines = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
	];
	for (const entry of entries) {
		lines.push('  <url>');
		lines.push(`    <loc>${escapeXml(entry.loc)}</loc>`);
		if (entry.lastmod) {
			const ms = Date.parse(entry.lastmod);
			if (Number.isFinite(ms)) lines.push(`    <lastmod>${new Date(ms).toISOString()}</lastmod>`);
		}
		lines.push('  </url>');
	}
	lines.push('</urlset>', '');
	return lines.join('\n');
}
