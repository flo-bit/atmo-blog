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
	sessions: cloudflareKV('OAUTH_SESSIONS'),
	states: cloudflareKV('OAUTH_STATES', { ttl: 600 })
});
