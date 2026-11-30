import { describe, expect, it, vi } from 'vitest';
import { MEASURE_LIMIT, cachedImageSizes, measureImages, webpSize } from './measure.js';

const did = 'did:plc:abc';
const cid = (n: number) => `bafkrei${'a'.repeat(50)}${String.fromCharCode(97 + (n % 26))}${n}`;

/** The first bytes of a WebP file of each kind, for the given size. */
function webp(kind: 'VP8 ' | 'VP8L' | 'VP8X', width: number, height: number): Uint8Array {
	const bytes = new Uint8Array(64);
	bytes.set(new TextEncoder().encode(`RIFF\0\0\0\0WEBP${kind}`));
	if (kind === 'VP8 ') {
		bytes.set([0x9d, 0x01, 0x2a], 23);
		bytes.set([width & 0xff, width >> 8, height & 0xff, height >> 8], 26);
	} else if (kind === 'VP8L') {
		const w = width - 1;
		const h = height - 1;
		bytes[20] = 0x2f;
		bytes[21] = w & 0xff;
		bytes[22] = ((w >> 8) & 0x3f) | ((h & 0x03) << 6);
		bytes[23] = (h >> 2) & 0xff;
		bytes[24] = (h >> 10) & 0x0f;
	} else {
		const w = width - 1;
		const h = height - 1;
		bytes.set([w & 0xff, (w >> 8) & 0xff, w >> 16, h & 0xff, (h >> 8) & 0xff, h >> 16], 24);
	}
	return bytes;
}

const response = (bytes: Uint8Array, status = 200) =>
	new Response(
		new ReadableStream({
			start(controller) {
				// In two parts, as a network would hand it over.
				controller.enqueue(bytes.subarray(0, 10));
				controller.enqueue(bytes.subarray(10));
				controller.close();
			}
		}),
		{ status }
	);

describe('WebP headers', () => {
	it.each(['VP8 ', 'VP8L', 'VP8X'] as const)('reads the size of a %s image', (kind) => {
		expect(webpSize(webp(kind, 1500, 1393))).toEqual({ width: 1500, height: 1393 });
	});

	it('reads nothing from what is not a WebP image', () => {
		expect(webpSize(new TextEncoder().encode('<html><head><title>504 Bad Gateway</title>'))).toBe(
			undefined
		);
		expect(webpSize(new Uint8Array(10))).toBeUndefined();
	});
});

describe('measuring uploaded images', () => {
	it('reads each image once from the CDN’s full-size version', async () => {
		const fetcher = vi.fn(async (url: string | URL | Request) =>
			String(url).includes(cid(1))
				? response(webp('VP8X', 2000, 1000))
				: response(webp('VP8 ', 640, 480))
		);
		const sizes = await measureImages(did, [cid(1), cid(2), cid(1)], fetcher as typeof fetch);
		expect(sizes).toEqual({
			[cid(1)]: { width: 2000, height: 1000 },
			[cid(2)]: { width: 640, height: 480 }
		});
		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(String(fetcher.mock.calls[0][0])).toBe(
			`https://cdn.bsky.app/img/feed_fullsize/plain/${did}/${cid(1)}@webp`
		);
	});

	it('leaves out images that fail, and measures no more than the first few', async () => {
		const many = Array.from({ length: MEASURE_LIMIT + 5 }, (_, n) => cid(n));
		const fetcher = vi.fn(async (url: string | URL | Request) => {
			if (String(url).includes(cid(0))) throw new Error('offline');
			if (String(url).includes(cid(1)))
				return response(new TextEncoder().encode('<html>504</html>'.padEnd(64)), 504);
			return response(webp('VP8 ', 10, 10));
		});
		const sizes = await measureImages(did, many, fetcher as typeof fetch);
		expect(fetcher).toHaveBeenCalledTimes(MEASURE_LIMIT);
		expect(Object.keys(sizes)).toHaveLength(MEASURE_LIMIT - 2);
		expect(sizes[cid(0)]).toBeUndefined();
	});

	it('measures nothing for a post without images', async () => {
		const fetcher = vi.fn();
		expect(await cachedImageSizes('key', did, [], fetcher as typeof fetch)).toEqual({});
		expect(fetcher).not.toHaveBeenCalled();
	});
});
