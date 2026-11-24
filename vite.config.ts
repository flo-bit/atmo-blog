import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { searchForWorkspaceRoot } from 'vite';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unwasm } from 'unwasm/plugin';
import { DEV_PORT } from './src/lib/site.ts';

// A locally linked kit (pnpm kit:local) lives outside this project.
const kitRoot = dirname(dirname(createRequire(import.meta.url).resolve('@atmo-dev/kit/theme.css')));

export default defineConfig({
	server: {
		host: '127.0.0.1',
		port: DEV_PORT,
		strictPort: true,
		fs: { allow: [searchForWorkspaceRoot(process.cwd()), kitRoot] }
	},
	resolve: {
		alias: {
			// OAuth 0.4.1 supports Kit 3 but its bundle retains this Kit 2 import.
			'$app/environment': '$app/env',
			...(process.env.VITEST
				? {
						'cloudflare:workers': fileURLToPath(
							new URL('./src/test/cloudflare.ts', import.meta.url)
						)
					}
				: {})
		},
		dedupe: ['svelte']
	},
	// The server runs in workerd. Without `node`, packages that offer a Node build beside a
	// portable one (the Jetstream client's `ws` transport, native timers) resolve to the latter.
	ssr: { resolve: { conditions: ['workerd', 'worker', 'module', 'development|production'] } },
	build: {
		rollupOptions: {
			// Emits `*.wasm?module` imports (Takumi's OG renderer) as Worker WASM modules.
			plugins: [unwasm({ esmImport: true, lazy: true })]
		}
	},
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			experimental: { remoteFunctions: true }
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
