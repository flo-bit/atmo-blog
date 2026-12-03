// Whether a post's description only repeats its text, so that the article page need not show it
// above the text. Meta tags and cards keep the description either way.

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	'#39': "'"
};

/** Lower-case words, without punctuation: what reads the same, compared. Linear in `text`. */
const plainWords = (text: string) =>
	text
		.normalize('NFKC')
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean);

/**
 * The words of a description, which may carry Markdown or HTML. The patterns cannot span an
 * opening `<` or `[` that is never closed, so they stay linear on any input.
 */
export function words(text: string): string[] {
	return plainWords(
		text
			.replace(/<[^<>]*>/g, ' ')
			.replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, name: string) => ENTITIES[name])
			.replace(/!\[[^[\]]*\]\([^()]*\)/g, ' ')
			.replace(/\[([^[\]]*)\]\([^()]*\)/g, '$1')
	);
}

/** The most of a description that is compared; a longer one is compared as if cut there. */
const MAX_DESCRIPTION = 5000;
/** How much of the text is read, at most, for each character of the description. */
const BODY_PER_CHAR = 10;

const ELLIPSIS = /(?:…|\.{3,})\s*$/;
/** Fewer opening words than this in common could be a summary that starts the same way. */
const MIN_WORDS = 4;
/** From this many words on, a description that is the opening with bits left out still repeats it. */
const LONG = 15;
/** The fewest words of the text, in a row, that each passage of such a description has. */
const RUN = 4;

/**
 * Whether `description` is the text, or its beginning, in other words: whitespace, Markdown,
 * HTML, punctuation and case aside. A beginning cut at a length may end in part of a word.
 * A long one may also be the opening and then later passages of the text, in order, with
 * headings, lists or other blocks left out.
 * Any of `texts` may match: the whole text, or its opening paragraphs, as plain text.
 */
export function repeatsText(
	description: string | undefined,
	texts: (string | undefined)[]
): boolean {
	if (!description) return false;
	const long = description.length > MAX_DESCRIPTION;
	const cut = long || ELLIPSIS.test(description);
	const said = words(long ? description.slice(0, MAX_DESCRIPTION) : description);
	if (!said.length) return false;
	return texts.some((text) => {
		// Already plain text. Only its start can be repeated: what is read is bounded.
		const read = Math.max(2000, description.length * BODY_PER_CHAR);
		const whole = (text ?? '').length <= read;
		const body = plainWords(whole ? (text ?? '') : text!.slice(0, read));
		return prefix(said, body, cut, whole) || (said.length >= LONG && excerpt(said, body));
	});
}

/** The description is the text's first words; its last may be cut short. */
function prefix(said: string[], body: string[], cut: boolean, whole: boolean) {
	if (said.length > body.length) return false;
	const last = said.length - 1;
	for (let i = 0; i < last; i++) if (said[i] !== body[i]) return false;
	if (said[last] === body[last])
		return (whole && said.length === body.length) || cut || last + 1 >= MIN_WORDS;
	// Cut short mid-word: with an ellipsis, or at a length, once enough words agree.
	return body[last].startsWith(said[last]) && (cut || last + 1 >= MIN_WORDS);
}

/** Where `run` is found in `body` from `from` on; its last word may be cut short. */
function find(body: string[], run: string[], from: number, cutLast: boolean) {
	outer: for (let j = from; j + run.length <= body.length; j++) {
		for (let k = 0; k < run.length; k++) {
			const word = body[j + k];
			const last = cutLast && k === run.length - 1;
			if (word !== run[k] && !(last && word.startsWith(run[k]))) continue outer;
		}
		return j;
	}
	return -1;
}

/**
 * The description is the text's opening and then passages of it, in order, each several words
 * long: paragraphs taken from it with headings, lists or images left out.
 */
function excerpt(said: string[], body: string[]) {
	let i = 0;
	let j = 0;
	while (i < said.length) {
		const size = Math.min(RUN, said.length - i);
		const run = said.slice(i, i + size);
		const at = i === 0 ? (find(body, run, 0, false) === 0 ? 0 : -1) : find(body, run, j, true);
		if (at < 0) return false;
		i += size;
		j = at + size;
		// The rest of the passage, word by word, while it agrees.
		while (i < said.length && j < body.length && said[i] === body[j]) {
			i++;
			j++;
		}
		// Its last word cut short.
		if (i === said.length - 1 && j < body.length && body[j].startsWith(said[i])) i++;
	}
	return true;
}
