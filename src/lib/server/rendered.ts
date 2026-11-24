import { parseArticleText } from '@atmo-dev/kit/articles-data';
import type { RichTextDocument } from '@atmo-dev/kit/richtext';
import { cachedRead } from './edge-cache.js';
import { highlightCode } from './highlight.js';
import { renderMath } from './math.js';

export type Rendered = {
	content: RichTextDocument;
	code: Record<string, string>;
	math: Record<string, string>;
};

const WEEK = 7 * 24 * 60 * 60;

/**
 * The text of a post as the page shows it: parsed, with its code highlighted and its formulas
 * rendered. That is the costly part of a page, and the same for every reader, so with `version`
 * it is kept in the edge cache. `version` names this version of the record as this build of
 * the app renders it, e.g. the app's version with the record's URI and CID.
 */
export function renderArticle(text: string, version?: string): Promise<Rendered> {
	const render = (): Rendered => {
		const content = parseArticleText(text);
		return { content, code: highlightCode(content), math: renderMath(content) };
	};
	return version ? cachedRead(`article/${version}`, WEEK, render) : Promise.resolve(render());
}
