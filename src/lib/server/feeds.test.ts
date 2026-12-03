import { describe, expect, it } from 'vitest';
import { buildPublicationRss, buildSitemapXml, escapeXml } from './feeds.js';

describe('RSS and sitemap XML builders', () => {
	it('escapes XML characters and strips disallowed control bytes', () => {
		expect(escapeXml('A & B <tag> "q" \'s\'\u0000\u0008\nok')).toBe(
			'A &amp; B &lt;tag&gt; &quot;q&quot; &apos;s&apos;\nok'
		);
	});

	it('builds a valid RSS 2.0 feed with Atom self link and escaped items', () => {
		const xml = buildPublicationRss({
			title: 'Notes & Sketches',
			link: 'https://atmo.blog/profile/alice.test/publication/blog',
			feedUrl: 'https://atmo.blog/profile/alice.test/publication/blog/rss.xml',
			description: 'Writing <openly>',
			items: [
				{
					title: 'Post #1 & more',
					link: 'https://atmo.blog/profile/did:plc:alice/publication/blog/article/1',
					guid: 'https://atmo.blog/profile/did:plc:alice/publication/blog/article/1',
					publishedAt: '2026-11-20T12:00:00.000Z',
					description: 'Summary',
					author: 'Alice (@alice.test)'
				}
			]
		});
		expect(xml).toContain('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">');
		expect(xml).toContain('<title>Notes &amp; Sketches</title>');
		expect(xml).toContain('<description>Writing &lt;openly&gt;</description>');
		expect(xml).toContain('rel="self" type="application/rss+xml"');
		expect(xml).toContain('<title>Post #1 &amp; more</title>');
		expect(xml).toContain('<pubDate>Fri, 20 Nov 2026 12:00:00 GMT</pubDate>');
		expect(xml).toContain(
			'<guid isPermaLink="true">https://atmo.blog/profile/did:plc:alice/publication/blog/article/1</guid>'
		);
		expect(xml).toContain('<lastBuildDate>Fri, 20 Nov 2026 12:00:00 GMT</lastBuildDate>');
	});

	it('marks a guid that is not an address', () => {
		const xml = buildPublicationRss({
			title: 'Notes',
			link: 'https://atmo.blog/x',
			feedUrl: 'https://atmo.blog/x/rss.xml',
			items: [
				{
					title: 'Post',
					link: 'https://atmo.blog/profile/did:plc:alice/publication/blog/article/1',
					guid: 'at://did:plc:alice/site.standard.document/1',
					isPermaLink: false,
					publishedAt: '2026-11-20T12:00:00.000Z'
				}
			]
		});
		expect(xml).toContain(
			'<guid isPermaLink="false">at://did:plc:alice/site.standard.document/1</guid>'
		);
	});

	it('builds a sitemap skipping invalid lastmod timestamps', () => {
		const xml = buildSitemapXml([
			{ loc: 'https://atmo.blog/' },
			{
				loc: 'https://atmo.blog/profile/did:plc:a/publication/blog/article/1',
				lastmod: '2026-11-21T00:00:00Z'
			},
			{
				loc: 'https://atmo.blog/profile/did:plc:a/publication/blog/article/2',
				lastmod: 'not-a-date'
			}
		]);
		expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
		expect(xml).toContain('<lastmod>2026-11-21T00:00:00.000Z</lastmod>');
		expect(xml).not.toContain('not-a-date');
	});
});
