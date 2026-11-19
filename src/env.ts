import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	ORIGIN: {},
	COOKIE_SECRET: {},
	CLIENT_ASSERTION_KEY: {}
});
