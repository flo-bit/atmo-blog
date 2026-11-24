import { getAuth } from '#lib/atproto/index.js';
import type { AtprotoAuth } from '@svelte-atproto/oauth/server';

export const handle: AtprotoAuth['handle'] = (input) => getAuth().handle(input);
