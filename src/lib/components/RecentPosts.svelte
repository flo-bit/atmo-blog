<script lang="ts">
	import { ArticleCard, articlePath } from '@atmo-dev/kit/articles';
	import { opensElsewhere, type ListedPost } from '../inline.js';
	import { imageUrl } from '../site.js';

	let {
		posts
	}: {
		posts: { uri: string; did: string; handle: string; publication: string; post: ListedPost }[];
	} = $props();
</script>

<ul class="divide-y divide-base-200 dark:divide-base-800">
	{#each posts as { uri, did, handle, post, publication } (uri)}
		<li class="py-7 first:pt-0">
			<ArticleCard
				article={post}
				href={(opensElsewhere(post) && post.url) || articlePath(handle, post.rkey)}
				external={opensElsewhere(post)}
				cover={post.cover ? imageUrl(did, post.cover, 'thumbnail') : undefined}
				layout="row"
				site={false}
			>
				{#snippet byline()}<span>{publication}</span>{/snippet}
			</ArticleCard>
		</li>
	{/each}
</ul>
