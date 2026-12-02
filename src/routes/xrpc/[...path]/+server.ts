import {
	API_METHODS,
	InvalidRequest,
	cacheKey,
	listDiscover,
	listHot,
	parseParams,
	type ApiMethod
} from '#lib/server/api.js';
import { index } from '#lib/server/contrail/runtime.js';
import type { RequestHandler } from './$types';

// The public read API. GET only, for any origin, the same for everyone: no cookies are read
// (`hooks.server.ts` does not run sign-in here), and every answer may be cached publicly.

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'GET, OPTIONS',
	'access-control-max-age': '86400'
};

/** Seconds a page may be served from a cache. The ranking itself changes hourly. */
const TTL: Record<ApiMethod, number> = {
	'blog.atmo.index.document.listDiscover': 60,
	'blog.atmo.index.document.listHot': 300
};

const isMethod = (path: string): path is ApiMethod =>
	(API_METHODS as readonly string[]).includes(path);

function json(body: unknown, status: number, cacheControl: string) {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			...CORS,
			'content-type': 'application/json',
			'cache-control': cacheControl,
			'x-robots-tag': 'noindex'
		}
	});
}

const edgeCache = () =>
	typeof caches !== 'undefined' && 'default' in caches
		? (caches as unknown as { default: Cache }).default
		: undefined;

export const GET: RequestHandler = async ({ params, url }) => {
	const method = params.path;
	if (!isMethod(method))
		return json(
			{ error: 'MethodNotImplemented', message: 'Method not implemented' },
			404,
			'public, max-age=3600'
		);

	let parsed: ReturnType<typeof parseParams>;
	try {
		parsed = parseParams(url.searchParams);
	} catch (cause) {
		if (cause instanceof InvalidRequest)
			return json({ error: 'InvalidRequest', message: cause.message }, 400, 'public, max-age=60');
		throw cause;
	}

	const ttl = TTL[method];
	const cacheControl = `public, max-age=${ttl}, s-maxage=${ttl}`;
	// A Worker's own answers do not pass through Cloudflare's cache: it is used here instead,
	// under the parameters in one order, so that repeats do not reach the database.
	const cache = edgeCache();
	const key = new Request(`https://api-cache.internal/${cacheKey(method, parsed)}`);
	const hit = await cache?.match(key).catch(() => undefined);
	if (hit) return new Response(hit.body, { status: hit.status, headers: hit.headers });

	let response: Response;
	try {
		const { db, contrail } = await index();
		const list = method === 'blog.atmo.index.document.listHot' ? listHot : listDiscover;
		response = json(await list(db, contrail, parsed), 200, cacheControl);
	} catch (cause) {
		if (cause instanceof InvalidRequest)
			return json({ error: 'InvalidRequest', message: cause.message }, 400, 'public, max-age=60');
		console.error('[api] Failed', method, cause);
		return json({ error: 'InternalServerError', message: 'Try again later' }, 500, 'no-store');
	}
	await cache?.put(key, response.clone()).catch(() => {});
	return response;
};

export const OPTIONS: RequestHandler = () =>
	new Response(null, {
		status: 204,
		headers: { ...CORS, 'access-control-allow-headers': 'content-type' }
	});

/** Not a read: nothing here changes anything. */
export const fallback: RequestHandler = () =>
	new Response(JSON.stringify({ error: 'MethodNotAllowed', message: 'Use GET' }), {
		status: 405,
		headers: { allow: 'GET, OPTIONS', 'content-type': 'application/json' }
	});
