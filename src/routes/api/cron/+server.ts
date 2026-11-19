import { env } from 'cloudflare:workers';
import { ingest } from '#lib/server/contrail/runtime.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const secret = (env as Env & { CRON_SECRET?: string }).CRON_SECRET;
	if (!secret || request.headers.get('X-Cron-Secret') !== secret)
		return new Response('Unauthorized', { status: 401 });
	if (!env.DB) return new Response('Blog index unavailable', { status: 503 });
	try {
		await ingest(env.DB);
		return new Response('OK');
	} catch (cause) {
		console.error('[blog index] Ingestion failed', cause);
		return new Response('Ingestion failed', { status: 503 });
	}
};
