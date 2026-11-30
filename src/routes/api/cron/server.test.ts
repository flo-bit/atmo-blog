import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:workers';

const ingest = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('#lib/server/contrail/runtime.js', () => ({ ingest }));

import { POST } from './+server.js';

function call(secret?: string) {
	const request = new Request('https://atmo.blog/api/cron', {
		method: 'POST',
		headers: secret !== undefined ? { 'X-Cron-Secret': secret } : {}
	});
	return POST({ request } as Parameters<typeof POST>[0]);
}

afterEach(() => {
	for (const key of Object.keys(env)) Reflect.deleteProperty(env, key);
	ingest.mockClear();
});

describe('POST /api/cron', () => {
	it('fails closed when CRON_SECRET is unset or wrong', async () => {
		expect((await call('anything')).status).toBe(401);
		Object.assign(env, { CRON_SECRET: 's3cr3t', DB: {} });
		expect((await call()).status).toBe(401);
		expect((await call('s3cr3')).status).toBe(401);
		expect((await call('wrong!')).status).toBe(401);
		expect(ingest).not.toHaveBeenCalled();
	});

	it('runs ingestion when CRON_SECRET matches', async () => {
		Object.assign(env, { CRON_SECRET: 's3cr3t', DB: { marker: true } });
		const res = await call('s3cr3t');
		expect(res.status).toBe(200);
		expect(ingest).toHaveBeenCalledOnce();
	});
});
