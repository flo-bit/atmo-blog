import { defineLexiconConfig } from '@atcute/lex-cli';

export default defineLexiconConfig({
	generate: {
		files: [
			'lexicons/custom/**/*.json',
			'lexicons/pulled/**/*.json',
			'lexicons/generated/**/*.json'
		],
		outdir: 'src/lib/contrail/types/'
	},
	// `pnpm exec lex-cli pull` refreshes the published record lexicons the index reads.
	pull: {
		outdir: 'lexicons/pulled/',
		clean: true,
		sources: [
			{
				type: 'atproto',
				mode: 'nsids',
				nsids: [
					'app.bsky.actor.profile',
					'com.atproto.label.defs',
					'com.atproto.repo.strongRef',
					'site.standard.document',
					'site.standard.graph.recommend',
					'site.standard.graph.subscription',
					'site.standard.publication',
					'site.standard.theme.basic',
					'site.standard.theme.color'
				]
			}
		]
	}
});
