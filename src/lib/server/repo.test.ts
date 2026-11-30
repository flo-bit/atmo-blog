import { describe, expect, it, vi } from 'vitest';

const loadMiniDoc = vi.hoisted(() => vi.fn());
vi.mock('@svelte-atproto/oauth/helper', () => ({ loadMiniDoc }));
vi.mock('@svelte-atproto/oauth/bsky', () => ({ loadBskyProfile: vi.fn() }));
vi.mock('./contrail/runtime.js', () => ({ index: vi.fn() }));

import { isBridgy, loadActor } from './repo.js';

describe('bridged accounts', () => {
	it('recognizes the bridge by its server or its handles', () => {
		expect(isBridgy('custom.example', 'https://atproto.brid.gy')).toBe(true);
		expect(isBridgy('example.web.brid.gy', 'https://pds.example')).toBe(true);
		expect(isBridgy('Someone.AP.Brid.gy', 'https://pds.example')).toBe(true);
		expect(isBridgy('notbrid.gy.example', 'https://pds.example')).toBe(false);
		expect(isBridgy('alice.example', 'https://pds.example')).toBe(false);
	});

	// Every profile, publication, post, feed and preview route starts with loadActor.
	it('are not found, whether asked for by handle or DID', async () => {
		loadMiniDoc.mockResolvedValueOnce({
			did: 'did:plc:bridgedpds',
			handle: 'custom.example',
			pds: 'https://atproto.brid.gy'
		});
		await expect(loadActor('did:plc:bridgedpds')).rejects.toMatchObject({ status: 404 });
		loadMiniDoc.mockResolvedValueOnce({
			did: 'did:plc:bridgedhandle',
			handle: 'example.web.brid.gy',
			pds: 'https://pds.example'
		});
		await expect(loadActor('example.web.brid.gy')).rejects.toMatchObject({ status: 404 });
		loadMiniDoc.mockResolvedValueOnce({
			did: 'did:plc:alice',
			handle: 'alice.example',
			pds: 'https://pds.example'
		});
		await expect(loadActor('alice.example')).resolves.toMatchObject({ did: 'did:plc:alice' });
	});
});
