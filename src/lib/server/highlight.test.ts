import { describe, expect, it } from 'vitest';
import { articleCodeKey, parseArticleText } from '@atmo-dev/kit/articles-data';
import { CODE_LANGUAGES } from '@atmo-dev/kit/articles';
import { AUTO_LANGUAGES, guessLanguage, highlightCode, highlightMarkup } from './highlight.js';

const fence = (lang: string, code: string) => `\`\`\`${lang}\n${code}\n\`\`\``;

describe('code highlighting when reading', () => {
	it('knows every language and name the editor highlights', () => {
		for (const language of CODE_LANGUAGES)
			for (const name of [language.name, ...(language.aliases ?? [])])
				expect(highlightMarkup('x', name), name).toBeDefined();
	});

	it('highlights Dockerfiles', () => {
		for (const name of ['dockerfile', 'docker'])
			expect(highlightMarkup('FROM node:24\nRUN pnpm install', name)).toContain('hljs-keyword');
	});

	it('guesses among the languages the editor guesses, in its order', () => {
		expect([...AUTO_LANGUAGES]).toEqual(
			CODE_LANGUAGES.filter((language) => language.auto).map((language) => language.name)
		);
		expect(guessLanguage('def greet(name):\n    print(f"Hello {name}")\n    return None')).toBe(
			'python'
		);
		expect(guessLanguage('')).toBeUndefined();
	});

	it('highlights a block without a language under its own key, and leaves plain text plain', () => {
		const python = 'def greet(name):\n    print(f"Hello {name}")\n    return None';
		const content = parseArticleText(
			[fence('', python), fence('text', 'def plain(): pass'), fence('ts', 'let a = 1;')].join(
				'\n\n'
			)
		);
		const code = highlightCode(content);
		const blocks = content.children.filter((block) => block.type === 'codeBlock');
		expect(blocks.map((block) => block.lang || undefined)).toEqual([undefined, 'text', 'ts']);
		expect(code[articleCodeKey(python, blocks[0].lang)]).toContain('hljs-keyword');
		expect(code[articleCodeKey('def plain(): pass', 'text')] ?? '').not.toContain('hljs-');
		expect(code[articleCodeKey('let a = 1;', 'ts')]).toContain('hljs-keyword');
	});
});
