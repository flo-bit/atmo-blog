<script lang="ts">
	import { Icon, IconButton } from '@atmo-dev/kit';
	import { ArticleCard, articlePath, documentUri } from '@atmo-dev/kit/articles';
	import { MessageCircle, Share } from '@sketchyicons/svelte';
	import { opensElsewhere, type ListedPost } from '../inline.js';
	import { evaluateModeration } from '../moderation.js';
	import { imageUrl } from '../site.js';
	import { comment, share } from '../ui.svelte.js';
	import RecommendButton from './RecommendButton.svelte';

	let {
		posts,
		handle,
		did,
		author = handle,
		recommended
	}: {
		posts: ListedPost[];
		handle: string;
		did: string;
		/** The author's name, for a comment written here. */
		author?: string;
		/** AT URIs of the posts the viewer recommends. With it, each post gets its actions below. */
		recommended?: string[];
	} = $props();
</script>

<ul class="divide-y divide-base-200 dark:divide-base-800">
	{#each posts as post (post.rkey)}
		{@const moderation = evaluateModeration(post.labels)}
		{#if moderation.action !== 'hide'}
			<li class="py-7 first:pt-0 last:pb-0">
				{#if moderation.action === 'warn'}
					<p class="mb-2 text-xs font-medium text-base-500">
						Content warning: {moderation.reasons.join(', ')}
					</p>
				{/if}
				<ArticleCard
					article={post}
					href={(opensElsewhere(post) && post.url) || articlePath(handle, post.rkey)}
					external={opensElsewhere(post)}
					cover={moderation.action === 'allow' && post.cover
						? imageUrl(did, post.cover, 'thumbnail')
						: undefined}
					layout="row"
					site={false}
				/>
				{#if recommended}
					{@const uri = documentUri(did, post.rkey)}
					<div class="mt-2 -mb-2 -ml-2.5 flex items-center gap-1 text-base-500">
						<RecommendButton document={uri} recommended={recommended.includes(uri)} icon />
						{#if post.bskyPost}
							<IconButton label="Comment" variant="ghost" onclick={() => comment(post, author)}>
								<Icon img={MessageCircle} size={18} />
							</IconButton>
						{/if}
						<IconButton label="Share on Bluesky" variant="ghost" onclick={() => share(did, post)}>
							<Icon img={Share} size={18} />
						</IconButton>
					</div>
				{/if}
			</li>
		{/if}
	{/each}
</ul>
