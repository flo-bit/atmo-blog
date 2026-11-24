import { env } from 'cloudflare:workers';
import { ORIGIN, COOKIE_SECRET, CLIENT_ASSERTION_KEY } from '$app/env/private';
// Side-effect: loads `com.atproto.*` lexicon types into the atcute Client.
import '@atcute/atproto';
import { DEV_PORT, scopes } from '../site.js';
import { createAtprotoAuth } from '@svelte-atproto/oauth/server';
import { cloudflareKV } from '@svelte-atproto/oauth/server/stores/cloudflare';

// To enable signup, add: signupPDS: 'https://your-pds.example/'
export const atproto = createAtprotoAuth({
	origin: ORIGIN,
	cookieSecret: COOKIE_SECRET,
	clientAssertionKey: CLIENT_ASSERTION_KEY,
	scope: scopes,
	devPort: DEV_PORT,
	// Pass bindings directly: the library's name-based adapter reads event.platform, which
	// SvelteKit 3 removed. Without a binding the library falls back to memory.
	sessions: () => (env.OAUTH_SESSIONS ? cloudflareKV(env.OAUTH_SESSIONS) : undefined),
	states: () => (env.OAUTH_STATES ? cloudflareKV(env.OAUTH_STATES, { ttl: 600 }) : undefined)
});
