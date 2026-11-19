<script lang="ts">
	import { Button } from '@atmo-dev/kit';
	import RecentPosts from '#lib/components/RecentPosts.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<div class="mx-auto w-full max-w-2xl px-5 pt-12 pb-24 sm:px-6">
	<h1 class="text-3xl font-semibold tracking-tight">Discover</h1>
	{#if data.indexing}
		<p class="mt-8 text-base-500">The blog index is still being prepared.</p>
	{:else if data.posts.length}
		<div class="mt-10"><RecentPosts posts={data.posts} /></div>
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
