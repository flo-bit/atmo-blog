import { getAuth } from '#lib/atproto/index.js';
import { READ_HERE_COOKIE } from '#lib/inline.js';
import { SITE_URL } from '#lib/site.js';
import type { AtprotoAuth } from '@svelte-atproto/oauth/server';

const PRIVATE_PATH =
	/^\/(?:settings(?:\/|$)|write(?:\/|$)|publication\/new(?:\/|$)|api\/|oauth\/)|\/edit(?:\/|$)/;

/** Where the site used to be. Its pages (not its static files) answer with the new address. */
const FORMER_HOSTS = new Set(['dev.atmo.blog']);

function appendVary(headers: Headers, value: string) {
	const current = headers.get('vary');
	if (!current) {
		headers.set('vary', value);
		return;
	}
	const parts = current.split(',').map((part) => part.trim().toLowerCase());
	if (!parts.includes(value.toLowerCase())) headers.set('vary', `${current}, ${value}`);
}

export const handle: AtprotoAuth['handle'] = async (input) => {
	const { url } = input.event;
	if (FORMER_HOSTS.has(url.hostname)) {
		return new Response(null, {
			status: 308,
			headers: { location: `${SITE_URL}${url.pathname}${url.search}`, 'cache-control': 'no-store' }
		});
	}
	const response = await getAuth().handle(input);
	const headers = new Headers(response.headers);

	if (!headers.has('x-content-type-options')) headers.set('x-content-type-options', 'nosniff');
	if (!headers.has('referrer-policy'))
		headers.set('referrer-policy', 'strict-origin-when-cross-origin');
	if (!headers.has('x-frame-options')) headers.set('x-frame-options', 'DENY');

	const { event } = input;
	const contentType = headers.get('content-type') ?? '';
	const isHtml = contentType.includes('text/html');
	const isPersonalized =
		!!event.locals.did ||
		event.cookies.get(READ_HERE_COOKIE) === '1' ||
		PRIVATE_PATH.test(event.url.pathname) ||
		headers.has('set-cookie');

	if (isPersonalized && (isHtml || !headers.has('cache-control'))) {
		headers.set('cache-control', 'private, no-store');
	} else if (isHtml && !headers.has('cache-control')) {
		headers.set('cache-control', 'public, max-age=0, must-revalidate');
	} else if (response.status === 308 && !headers.has('cache-control')) {
		// Browsers keep a permanent redirect for good otherwise, and a handle can change hands.
		headers.set('cache-control', 'public, max-age=3600');
	}

	if (isHtml) appendVary(headers, 'Cookie');

	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers
	});
};
