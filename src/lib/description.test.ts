import { describe, expect, it } from 'vitest';
import { autoDescription, lead, parseArticleText, plainText } from '@atmo-dev/kit/articles-data';
import { repeatsText, words } from './description.js';

const markdown = (text: string) => {
	const content = parseArticleText(text);
	return [lead(content), plainText(content)];
};

describe('a description that repeats the text', () => {
	it('compares words, without Markdown, HTML, punctuation or case', () => {
		expect(words('**Hello**, <em>world</em> &amp; [you](https://a.b)!')).toEqual([
			'hello',
			'world',
			'you'
		]);
	});

	it('is the whole text', () => {
		expect(repeatsText('Short and sweet.', ['Short and sweet.'])).toBe(true);
		expect(repeatsText('One  line\n\nanother', ['One line another'])).toBe(true);
	});

	it('is the start of the text, cut with an ellipsis, even mid-word', () => {
		const text = 'started dingling with this thing here. love it so far. simple and lean.';
		expect(repeatsText('started dingling with this thing here. love it ...', [text])).toBe(true);
		expect(repeatsText('started dingling with this thing he…', [text])).toBe(true);
	});

	it('is the opening sentences, without an ellipsis', () => {
		expect(
			repeatsText('A long walk in the rain.', ['A long walk in the rain. Then tea, and bed.'])
		).toBe(true);
	});

	it('is the start of a Markdown post, as its editor fills it in', () => {
		const text = 'The **first** paragraph, with a [link](https://example.com).\n\n# Notes\n\nMore.';
		expect(repeatsText('The first paragraph, with a link.', markdown(text))).toBe(true);
		const titled = `# Notes\n\n${text}`;
		expect(repeatsText(autoDescription(parseArticleText(titled)), markdown(titled))).toBe(true);
	});

	it('is the post made elsewhere that prompted this (pckt, cut with "...")', () => {
		const text =
			"started dingling with this thing here. love it so far. simple and lean. i think this is what 'micro blogging' was meant to be before the concept was wildly misappropriated for text message based social apps. \n\npckt.blog's performance in terms of providing accessible web content and supporting publishers in creating it is not bad compared to most websites but i'm still disappointed WCAG 2.2. compliance isn't a bigger priority overall. e.g. all the responsibility is placed on assistive technologies or on the readers' abilities with some of its interface and interaction designs";
		const description =
			"started dingling with this thing here. love it so far. simple and lean. i think this is what 'micro blogging' was meant to be before the concept was wildly misappropriated for text message based social apps. pckt.blog's performance in terms of providing accessible web content and supporting publishers in creating it is not bad compared to most websites but i'm still disappointed WCAG 2.2. compliance isn't a bigger priority overall. e.g. all the responsibility is placed on assistive technologies ...";
		expect(repeatsText(description, [text])).toBe(true);
	});

	it('is the opening and later passages, with a list left out', () => {
		const text = markdown(
			"i'm nearing the 10 year mark of my career in app development.\n\nmaybe you've used some apps i've worked on! i've worked on almost every type of app:\n\n- apps for hardware\n- apps for travel\n\ni feel it's cliche to say \"i've learned so much\" because the patterns changed so much."
		);
		const description =
			"i'm nearing the 10 year mark of my career in app development. maybe you've used some apps i've worked on! i've worked on almost every type of app: i feel it's cliche to say i've learned so much because the patt...";
		expect(repeatsText(description, text)).toBe(true);
	});

	it('is not a summary of its own', () => {
		const texts = markdown('The first paragraph is about something.\n\nAnd more.');
		expect(repeatsText('What this post is about, in brief.', texts)).toBe(false);
		expect(repeatsText('The first paragraph is about nothing.', texts)).toBe(false);
		expect(repeatsText('The first paragraph is about something else entirely.', texts)).toBe(false);
		// Starts as the text does, then says something of its own.
		const long = markdown(
			'Okayama gets less attention than Hiroshima or Kyoto, but it is a good place to drink in autumn.\n\nOct 17: beer days at the old school.'
		);
		expect(
			repeatsText(
				'Okayama gets less attention than Hiroshima or Kyoto, but it is a good place to drink in autumn. Here are the dates I would not miss.',
				long
			)
		).toBe(false);
	});

	it('is not a few words the text happens to start with', () => {
		expect(repeatsText('A note', ['A note on tools, and why I use them.'])).toBe(false);
		expect(repeatsText('Tools', ['Tools I use every day.'])).toBe(false);
	});

	it('is not a cut-off word that differs', () => {
		expect(repeatsText('The start of somet…', ['The start of another thing'])).toBe(false);
	});

	it('is nothing when there is no description or no text', () => {
		expect(repeatsText(undefined, ['Text'])).toBe(false);
		expect(repeatsText('', ['Text'])).toBe(false);
		expect(repeatsText('…', ['Text'])).toBe(false);
		expect(repeatsText('A description', [undefined, ''])).toBe(false);
	});

	it('is quick on any text, however its brackets are left open', () => {
		const code = parseArticleText('```haskell\n' + 'x <- getLine\n'.repeat(8000) + '```');
		const cases: [string, string[]][] = [
			['a description of a few words, long enough', ['<'.repeat(100_000)]],
			['a description of a few words, long enough', ['['.repeat(100_000)]],
			['a b a b a b a b x', ['a < b '.repeat(30_000)]],
			[
				'a long description with words that do not match the code at all here',
				[lead(code), plainText(code)]
			],
			['<'.repeat(5000) + '[a]('.repeat(5000), ['x < y '.repeat(30_000)]]
		];
		for (const [description, texts] of cases) {
			const start = performance.now();
			repeatsText(description, texts);
			expect(performance.now() - start).toBeLessThan(100);
		}
		const start = performance.now();
		words('<'.repeat(100_000) + '[x]('.repeat(25_000));
		expect(performance.now() - start).toBeLessThan(100);
	});

	it('does not take the start of a long text for all of it', () => {
		const text = 'word '.repeat(5000);
		expect(repeatsText('word word', [text])).toBe(false);
		expect(repeatsText('word word', ['word word'])).toBe(true);
	});
});
