import {
	LEAFLET_CONTENT,
	LEAFLET_DOCUMENT_FORMAT,
	OFFPRINT_CONTENT,
	PCKT_CONTENT,
	buildRenderTree,
	isStructuredBlockFormat,
	type BlockNode,
	type StandardSiteDocument
} from '@standard-reader/renderer-core';
import { articleCodeKey } from '@atmo-dev/kit/articles-data';
import { highlightMarkup } from './highlight.js';
import { texMarkup } from './math.js';

// Posts made elsewhere, shown here: their content is read by standard-reader's renderer.

const contentOf = (record: unknown) =>
	(record as { content?: unknown } | null | undefined)?.content as
		{ $type?: unknown } | null | undefined;

/** Whether a document's content is in a format that can be shown here. By name only: cheap. */
export function readable(record: unknown): boolean {
	const format = contentOf(record)?.$type;
	return (
		typeof format === 'string' &&
		(format === LEAFLET_CONTENT ||
			format === LEAFLET_DOCUMENT_FORMAT ||
			format === PCKT_CONTENT ||
			format === OFFPRINT_CONTENT ||
			isStructuredBlockFormat(format))
	);
}

/**
 * Blocks that only work on the post's own site: nothing is shown for them here. Raw HTML is
 * among them, since it is the author's site that vouches for it, not this one.
 */
const ELSEWHERE_ONLY: ReadonlySet<string> = new Set([
	'html',
	'htmlEmbed',
	'unknown',
	'leaflet.poll',
	'leaflet.signup',
	'leaflet.standardSitePost',
	'leaflet.standardSitePublication',
	'pckt.gallery',
	'pckt.noteEmbed',
	'offprint.component'
]);

export type ExternalBody = {
	/** For the renderer, which reads the content again in the browser. */
	document: StandardSiteDocument;
	/** Some of the post is not shown here. */
	incomplete: boolean;
	/** Formulas as KaTeX markup, by their source. */
	math: Record<string, string>;
	/** Code blocks as highlight.js markup, by `articleCodeKey`. */
	code: Record<string, string>;
};

/** The text of a post made elsewhere, when there is anything of it to show here. */
export function externalBody(
	record: unknown,
	did: string,
	description?: string
): ExternalBody | null {
	if (!readable(record)) return null;
	const document: StandardSiteDocument = {
		content: contentOf(record),
		authorDid: did,
		description: description ?? null
	};
	let tree;
	try {
		tree = buildRenderTree(document);
	} catch {
		return null;
	}
	if (!tree) return null;

	let shown = 0;
	let missing = 0;
	const math: Record<string, string> = {};
	const code: Record<string, string> = {};
	const walk = (nodes: BlockNode[], depth: number) => {
		if (depth > 40) return;
		for (const node of nodes) {
			if (ELSEWHERE_ONLY.has(node.type)) missing++;
			else if (node.type !== 'leaflet.pageEmbed') shown++;
			if (node.type === 'code' && node.language && Object.keys(code).length < 200) {
				const markup = highlightMarkup(node.code, node.language);
				if (markup) code[articleCodeKey(node.code, node.language)] = markup;
			} else if (
				node.type === 'math' &&
				!Object.hasOwn(math, node.tex) &&
				node.tex.length <= 5000
			) {
				const markup = Object.keys(math).length < 500 ? texMarkup(node.tex, true) : undefined;
				if (markup) math[node.tex] = markup;
			} else if (node.type === 'leaflet.pageEmbed') walk(node.children, depth + 1);
			else if (node.type === 'bulletList' || node.type === 'orderedList')
				for (const item of node.items) walk(item.children, depth + 1);
		}
	};
	walk(tree.children, 0);
	return shown ? { document, incomplete: missing > 0, math, code } : null;
}
