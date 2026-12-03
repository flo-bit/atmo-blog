import { describe, expect, it } from 'vitest';
import { externalBody, readable } from './external.js';

const did = 'did:plc:abc';
const block = (type: string, fields: Record<string, unknown>) => ({
	$type: 'pub.leaflet.pages.linearDocument#block',
	block: { $type: `pub.leaflet.blocks.${type}`, ...fields }
});
const leaflet = (...blocks: unknown[]) => ({
	title: 'A post',
	content: {
		$type: 'pub.leaflet.content',
		pages: [{ $type: 'pub.leaflet.pages.linearDocument', blocks }]
	}
});
const text = block('text', { plaintext: 'Hello', facets: [] });
const poll = block('poll', {
	pollRef: { uri: `at://${did}/pub.leaflet.poll.definition/3kpoll`, cid: 'bafyreia' }
});

describe('posts made elsewhere', () => {
	it('knows the formats it can show by name', () => {
		expect(readable(leaflet(text))).toBe(true);
		expect(readable({ content: { $type: 'blog.pckt.content' } })).toBe(true);
		expect(readable({ content: { $type: 'com.example.unknown' } })).toBe(false);
		expect(readable({ title: 'Only a title' })).toBe(false);
		expect(readable(null)).toBe(false);
	});

	it('shows text, and renders formulas for it', () => {
		const body = externalBody(leaflet(text, block('math', { tex: 'x^2' })), did);
		expect(body?.incomplete).toBe(false);
		expect(body?.math['x^2']).toContain('katex');
		expect(body?.document.authorDid).toBe(did);
	});

	it('highlights code, under the names Leaflet gives languages', () => {
		const code = (language: string) =>
			Object.values(
				externalBody(leaflet(block('code', { plaintext: 'const a = 1', language })), did)?.code ??
					{}
			);
		expect(code('ts-tags')[0]).toContain('hljs-keyword');
		expect(code('javascript')[0]).toContain('hljs-keyword');
		expect(code('klingon')).toEqual([]);
	});

	it('says so when parts only work on the post’s own site', () => {
		expect(externalBody(leaflet(text, poll), did)?.incomplete).toBe(true);
	});

	it('has nothing to show for a post of only such parts, an empty one or an unknown format', () => {
		expect(externalBody(leaflet(poll), did)).toBeNull();
		expect(externalBody(leaflet(), did)).toBeNull();
		expect(externalBody({ content: { $type: 'com.example.unknown' } }, did)).toBeNull();
	});
});

describe('images of posts made elsewhere', () => {
	const blob = (link: string) => ({
		$type: 'blob',
		ref: { $link: link },
		mimeType: 'image/png',
		size: 1
	});
	const a = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';
	const b = 'bafkreibmowpffr6mk4p5r7nsnalpafawjig4aqe3wmhqiiyvthub3whruq';
	const c = 'bafkreiefnl6obbto2bm3ucu3tujf77bs6yej43p5756qgawaeismht7l4i';

	it('keeps the size the record gives, and lists uploaded images without one', () => {
		const body = externalBody(
			leaflet(
				block('image', { image: blob(a), aspectRatio: { width: 1600, height: 900 }, alt: '' }),
				block('image', { image: blob(b), alt: '' }),
				// Proportions only: kept for its space, and measured for its pixels.
				block('image', { image: blob(c), aspectRatio: { width: 4, height: 3 }, alt: '' }),
				text
			),
			did
		);
		expect(body?.sizes).toEqual({
			[a]: { width: 1600, height: 900 },
			[c]: { width: 1000, height: 750 }
		});
		expect(body?.unsized).toEqual([b, c]);
		expect(body?.lead).toContain(a);
	});

	it('takes pckt’s natural size, and sizes for images on other sites', () => {
		const pckt = (attrs: Record<string, unknown>) => ({ $type: 'blog.pckt.block.image', attrs });
		const body = externalBody(
			{
				content: {
					$type: 'blog.pckt.content',
					items: [
						{ $type: 'blog.pckt.block.text', plaintext: 'Hello' },
						{ $type: 'blog.pckt.block.text', plaintext: 'Again' },
						{ $type: 'blog.pckt.block.text', plaintext: 'And again' },
						pckt({ src: `blob:${a}`, blob: blob(a), naturalWidth: 800, naturalHeight: 600 }),
						pckt({ src: 'https://example.com/a.jpg', aspectRatio: { width: 4, height: 3 } }),
						pckt({ src: 'https://example.com/b.jpg' })
					]
				}
			},
			did
		);
		expect(body?.sizes).toEqual({
			[a]: { width: 800, height: 600 },
			'https://example.com/a.jpg': { width: 1000, height: 750 }
		});
		// An image on another site is not measured here.
		expect(body?.unsized).toEqual([]);
		// Not among the first blocks: nothing loads ahead.
		expect(body?.lead).toBeUndefined();
	});

	it('gives its text as read, to compare the description with', () => {
		const body = externalBody(
			{
				content: {
					$type: 'blog.pckt.content',
					items: [
						{ $type: 'blog.pckt.block.text', plaintext: 'started dingling with this. ' },
						{ $type: 'blog.pckt.block.text', plaintext: 'pckt.blog is simple and lean.' }
					]
				}
			},
			did
		);
		expect(body?.text).toBe('started dingling with this. \n\npckt.blog is simple and lean.');
		expect(externalBody(leaflet(text, poll), did)?.text).toBe('Hello');
	});
});
