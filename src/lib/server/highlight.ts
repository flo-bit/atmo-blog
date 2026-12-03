import hljs from 'highlight.js/lib/common';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import { articleCodeKey } from '@atmo-dev/kit/articles-data';
import type { RichTextDocument } from '@atmo-dev/kit/richtext';

// The editor (Kit's CODE_LANGUAGES) knows Dockerfiles; highlight.js's common set does not.
hljs.registerLanguage('dockerfile', dockerfile);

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

/**
 * What a block without a language may be guessed as: the editor's own choice (Kit's
 * `CODE_LANGUAGES` marked `auto`), in its order, so that a post reads as it was written.
 */
export const AUTO_LANGUAGES = [
	'bash',
	'c',
	'cpp',
	'css',
	'diff',
	'go',
	'xml',
	'java',
	'javascript',
	'json',
	'python',
	'rust',
	'sql',
	'typescript',
	'yaml'
] as const;

/** As in the editor, a guess reads only the start of a block. */
const DETECT_LENGTH = 2000;
const MAX_LENGTH = 50_000;
/** Blocks without a language guessed in one post; the rest are shown plain. */
const MAX_GUESSES = 50;

/** One code block as highlight.js markup; undefined for an unknown language or a huge block. */
export function highlightMarkup(value: string, lang: string): string | undefined {
	if (value.length >= MAX_LENGTH) return undefined;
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
 * The language a block without one most likely is, as the editor guesses it: the first of
 * `AUTO_LANGUAGES` whose highlighting of the block's start is the most relevant, if any is.
 */
export function guessLanguage(value: string): string | undefined {
	const sample = value.slice(0, DETECT_LENGTH);
	let best: string | undefined;
	let relevance = 0;
	for (const language of AUTO_LANGUAGES) {
		try {
			const result = hljs.highlight(sample, { language, ignoreIllegals: true });
			if (result.relevance > relevance) [best, relevance] = [language, result.relevance];
		} catch {
			// Not this one.
		}
	}
	return best;
}

/**
 * Highlighted HTML for the code blocks, by `articleCodeKey`: those that name a known language,
 * and those that name none as the language guessed for them. The markup is highlight.js
 * output: escaped text in `<span class="hljs-…">`.
 */
export function highlightCode(document: RichTextDocument): Record<string, string> {
	const result: Record<string, string> = {};
	let guesses = 0;
	const walk = (blocks: RichTextDocument['children']) => {
		for (const block of blocks) {
			if (block.type === 'blockquote' || block.type === 'footnoteDefinition') walk(block.children);
			else if (block.type === 'list') block.items.forEach(walk);
			else if (block.type === 'codeBlock') {
				let language = block.lang;
				if (!language && block.value.length < MAX_LENGTH && guesses++ < MAX_GUESSES)
					language = guessLanguage(block.value);
				const markup = language ? highlightMarkup(block.value, language) : undefined;
				if (markup) result[articleCodeKey(block.value, block.lang)] = markup;
			}
		}
	};
	walk(document.children);
	return result;
}
