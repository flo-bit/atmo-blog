import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderArticle } from './rendered.js';

const text = 'Some $x^2$ and\n\n```js\nlet a = 1;\n```';

/** The Cache API, as far as the read-through cache uses it. */
function stubCache() {
	const kept = new Map<string, string>();
	const cache = {
		match: vi.fn(async (request: Request) =>
			kept.has(request.url) ? new Response(kept.get(request.url)) : undefined
		),
		put: vi.fn(async (request: Request, response: Response) => {
			kept.set(request.url, await response.text());
		})
	};
	vi.stubGlobal('caches', { default: cache });
	return { cache, kept };
}

afterEach(() => vi.unstubAllGlobals());

describe('rendered articles', () => {
	it('renders the text, its code and its formulas', async () => {
		const { content, code, math } = await renderArticle(text);
		expect(content.children.map((block) => block.type)).toEqual(['paragraph', 'codeBlock']);
		expect(Object.values(code)[0]).toContain('hljs-keyword');
		expect(Object.values(math)[0]).toContain('katex');
	});

	it('renders every time where there is no cache, or no version to keep it by', async () => {
		expect(await renderArticle(text, 'v1/at://did:plc:a/doc/1@cid-1')).toEqual(
			await renderArticle(text)
		);
		const { cache } = stubCache();
		await renderArticle(text);
		expect(cache.match).not.toHaveBeenCalled();
	});

	it('keeps a version in the edge cache, and another version apart from it', async () => {
		const { cache, kept } = stubCache();
		const first = await renderArticle(text, 'v1/at://did:plc:a/doc/1@cid-1');
		expect(cache.put).toHaveBeenCalledTimes(1);
		expect(cache.put.mock.calls[0][1].headers.get('cache-control')).toBe('max-age=604800');
		// Read back from the cache: what comes out is what was kept, whatever the text now is.
		expect(await renderArticle('Changed.', 'v1/at://did:plc:a/doc/1@cid-1')).toEqual(first);
		expect(cache.put).toHaveBeenCalledTimes(1);
		const edited = await renderArticle('Changed.', 'v1/at://did:plc:a/doc/1@cid-2');
		expect(edited.content).not.toEqual(first.content);
		expect(kept.size).toBe(2);
		// The key is one path segment, whatever is in the URI.
		expect([...kept.keys()].every((url) => new URL(url).pathname.split('/').length === 2)).toBe(
			true
		);
	});

	it('still renders when the cache fails', async () => {
		vi.stubGlobal('caches', {
			default: {
				match: async () => Promise.reject(new Error('down')),
				put: async () => Promise.reject(new Error('down'))
			}
		});
		const { content } = await renderArticle(text, 'v1/x');
		expect(content.children).toHaveLength(2);
	});
});
