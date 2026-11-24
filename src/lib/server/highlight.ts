import hljs from 'highlight.js/lib/common';
import { articleCodeKey } from '@atmo-dev/kit/articles-data';
import type { RichTextDocument } from '@atmo-dev/kit/richtext';

/** Names other editors give languages (Leaflet's are Shiki's), as highlight.js knows them. */
const ALIASES: Record<string, string> = {
	shellscript: 'bash',
	'ts-tags': 'typescript',
	jsonc: 'json',
	json5: 'json',
	jsx: 'javascript',
	tsx: 'typescript',
	docker: 'dockerfile',
	html: 'xml',
	svelte: 'xml',
	vue: 'xml'
};

/** One code block as highlight.js markup; undefined for an unknown language or a huge block. */
export function highlightMarkup(value: string, lang: string): string | undefined {
	if (value.length >= 50_000) return undefined;
	const name = lang.toLowerCase();
	const language = ALIASES[name] ?? name;
	if (!hljs.getLanguage(language)) return undefined;
	try {
		return hljs.highlight(value, { language, ignoreIllegals: true }).value;
	} catch {
		// Shown without highlighting.
		return undefined;
	}
}

/**
 * Highlighted HTML for the code blocks that name a known language, by `articleCodeKey`. The markup
 * is highlight.js output: escaped text in `<span class="hljs-…">`.
 */
export function highlightCode(document: RichTextDocument): Record<string, string> {
	const result: Record<string, string> = {};
	const walk = (blocks: RichTextDocument['children']) => {
		for (const block of blocks) {
			if (block.type === 'blockquote' || block.type === 'footnoteDefinition') walk(block.children);
			else if (block.type === 'list') block.items.forEach(walk);
			else if (block.type === 'codeBlock' && block.lang) {
				const markup = highlightMarkup(block.value, block.lang);
				if (markup) result[articleCodeKey(block.value, block.lang)] = markup;
			}
		}
	};
	walk(document.children);
	return result;
}
