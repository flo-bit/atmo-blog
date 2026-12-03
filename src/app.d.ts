// See https://svelte.dev/docs/kit/types#app.d.ts
import type { OAuthSession, Client, Did } from '@svelte-atproto/oauth/server';
import type { AtTagMetadata } from '@atmo-dev/kit/at-tags';
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			session: OAuthSession | null;
			client: Client | null;
			did: Did | null;
		}
		interface PageData {
			pageTitle?: string;
			pageDescription?: string;
			/** Open Graph type for this page; defaults to `website`. */
			ogType?: 'website' | 'article';
			/** The image of the page's link preview; the site's own without it. */
			ogImage?: string;
			/** The page's one address, for `og:url` and the canonical link. */
			canonical?: string;
			/** Accessible alt text for the page's Open Graph image. */
			ogImageAlt?: string;
			atTags?: AtTagMetadata;
		}
		// interface PageState {}
		interface Platform {
			env: Env;
			ctx: ExecutionContext;
		}
	}
}

export {};
