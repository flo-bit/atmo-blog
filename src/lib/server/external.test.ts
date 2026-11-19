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
