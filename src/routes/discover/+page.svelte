<script lang="ts">
	import { Button } from '@atmo-dev/kit';
	import { ArticleCard, articlePath } from '@atmo-dev/kit/articles';
	import { opensElsewhere } from '#lib/inline.js';
	import { blobPath } from '#lib/site.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<div class="mx-auto w-full max-w-2xl px-5 pt-12 pb-24 sm:px-6">
	<h1 class="text-3xl font-semibold tracking-tight">Discover</h1>
	{#if data.indexing}
		<p class="mt-8 text-base-500">The blog index is still being prepared.</p>
	{:else if data.posts.length}
		<ul class="mt-10 divide-y divide-base-200 dark:divide-base-800">
			{#each data.posts as { uri, did, handle, post, publication } (uri)}
				<li class="py-7 first:pt-0">
					<ArticleCard
						article={post}
						href={(opensElsewhere(post) && post.url) || articlePath(handle, post.rkey)}
						external={opensElsewhere(post)}
						cover={post.cover ? blobPath(did, post.cover) : undefined}
						layout="row"
						site={false}
					>
						{#snippet byline()}<span>{publication}</span>{/snippet}
					</ArticleCard>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="mt-8 text-base-500">No posts to show.</p>
	{/if}
	{#if data.cursor}
		<div class="mt-6">
			<Button variant="secondary" href="/discover?cursor={encodeURIComponent(data.cursor)}"
				>Older posts</Button
			>
		</div>
	{/if}
</div>
