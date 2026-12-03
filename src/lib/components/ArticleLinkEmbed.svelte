<script lang="ts">
	import { Surface, type LinkEmbedProps } from '@atmo-dev/kit';
	import {
		ArticleCard,
		type ArticleLinkEmbedRef,
		type LinkedArticle
	} from '@atmo-dev/kit/articles';
	import { imageUrl, postPath } from '../site.js';

	// Kit's article card for a link to a post here, opening at the post's one address whichever
	// form the link has: Kit's own only knows the former short one.
	let { url, ref, data, fallback }: LinkEmbedProps<ArticleLinkEmbedRef, LinkedArticle> = $props();

	let found = $state<{ url: string; linked: LinkedArticle | null }>();
	let linked = $derived(data !== undefined ? data : found?.url === url ? found.linked : null);
	$effect(() => {
		if (data !== undefined) return;
		const link = url;
		let current = true;
		void ref
			.loadArticle(ref.actor, ref.rkey)
			.then((result) => {
				if (current)
					found = { url: link, linked: result?.article.rkey === ref.rkey ? result : null };
			})
			.catch(() => {});
		return () => {
			current = false;
		};
	});
	let by = $derived([linked?.author, linked?.publication].filter(Boolean).join(' · '));
</script>

{#if linked}
	<Surface class="max-w-sm p-4">
		<ArticleCard
			article={linked.article}
			href={linked.article.url ?? postPath(linked.did, linked.article)}
			external={!!linked.article.url}
			cover={linked.article.cover
				? imageUrl(linked.did, linked.article.cover, 'thumbnail')
				: undefined}
		>
			{#snippet byline()}{#if by}<span>{by}</span>{/if}{/snippet}
		</ArticleCard>
	</Surface>
{:else}{@render fallback()}{/if}
