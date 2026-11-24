import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { IMAGE_PLACEHOLDERS, parseOgHtml } from '#lib/server/og/takumi.js';
import ArticleOgImage from './ArticleOgImage.svelte';

type TakumiNode = { type: string; text?: string; tw?: string; children?: TakumiNode[] };
const cover = { image: IMAGE_PLACEHOLDERS.card, background: IMAGE_PLACEHOLDERS.background };

async function parse(text: string, withCover = true) {
	const { body } = render(ArticleOgImage, {
		props: { title: text, publication: text, author: text, cover: withCover ? cover : undefined }
	});
	return (await parseOgHtml(body)).node as TakumiNode;
}

const shape = (node: TakumiNode): unknown => [node.type, (node.children ?? []).map(shape)];
const texts = (node: TakumiNode): string[] => [
	...(node.text !== undefined ? [node.text] : []),
	...(node.children ?? []).flatMap(texts)
];
const images = (node: TakumiNode): number =>
	(node.type === 'image' ? 1 : 0) + (node.children ?? []).reduce((sum, c) => sum + images(c), 0);

describe('ArticleOgImage markup', () => {
	it.each([
		'<img src="https://evil.test/x"> & <b>bold</b> "quotes"',
		'x"><img src=https://evil.test/x><div tw="absolute inset-0 bg-red-500">',
		"it's <script>alert(1)</script> &amp; &lt;b&gt;",
		'Notes class="intro" for <div class="x">'
	])('keeps title, publication and author as text nodes: %s', async (text) => {
		const hostile = await parse(text);
		expect(shape(hostile)).toEqual(shape(await parse('Plain')));
		expect(texts(hostile).filter((value) => value === text)).toHaveLength(3);
	});

	it('shows the cover twice, as itself and as the backdrop, and nothing without one', async () => {
		expect(images(await parse('Plain'))).toBe(2);
		expect(images(await parse('Plain', false))).toBe(0);
	});

	it('passes template classes to Takumi as tw', async () => {
		const find = (node: TakumiNode): TakumiNode | undefined =>
			node.type === 'text' && node.tw?.includes('font-bold')
				? node
				: (node.children ?? []).map(find).find(Boolean);
		expect(find(await parse('Plain'))?.tw).toContain('text-5xl');
		expect(find(await parse('Plain', false))?.tw).toContain('text-6xl');
	});
});
