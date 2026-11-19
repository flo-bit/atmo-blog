import katex from 'katex';
import { articleMathKey } from '@atmo-dev/kit/articles-data';
import type { RichTextDocument } from '@atmo-dev/kit/richtext';

type Node = {
	type?: unknown;
	value?: unknown;
	children?: unknown;
	items?: unknown;
	rows?: unknown;
};

/** One formula as KaTeX markup; undefined when it cannot be rendered. */
export function texMarkup(value: string, display: boolean): string | undefined {
	try {
		return katex.renderToString(value, {
			displayMode: display,
			throwOnError: false,
			strict: 'ignore',
			trust: false,
			maxExpand: 1000
		});
	} catch {
		// Shown as its source.
		return undefined;
	}
}

/**
 * The formulas of a document as KaTeX markup, by `articleMathKey`. Rendered here so that reading a
 * post needs no math code in the browser, only the stylesheet.
 */
export function renderMath(document: RichTextDocument): Record<string, string> {
	const result: Record<string, string> = {};
	let count = 0;
	const render = (value: string, display: boolean) => {
		const key = articleMathKey(value, display);
		if (key in result || value.length > 5000 || ++count > 500) return;
		const markup = texMarkup(value, display);
		if (markup) result[key] = markup;
	};
	// Formulas on their own lines are blocks; those in a line sit among inline nodes.
	const walk = (value: unknown, block: boolean, depth: number) => {
		if (depth > 40 || value === null || typeof value !== 'object') return;
		if (Array.isArray(value)) return value.forEach((item) => walk(item, block, depth + 1));
		const node = value as Node;
		if (node.type === 'math' && typeof node.value === 'string') return render(node.value, block);
		const inline = node.type === 'paragraph' || node.type === 'heading' || !block;
		walk(node.children, !inline, depth + 1);
		walk(node.items, true, depth + 1);
		walk(node.rows, false, depth + 1);
	};
	walk(document.children, true, 0);
	return result;
}
