<script lang="ts">
	import { Button } from '@atmo-dev/kit';
	import growth from '#lib/assets/growth.svg';
	import RecentPosts from '#lib/components/RecentPosts.svelte';
	import { profilePath } from '#lib/site.js';
	import { newPost } from '#lib/ui.svelte.js';

	let { data } = $props();
</script>

<div class="m-auto w-full max-w-2xl px-6 py-16 text-center">
	<!-- The drawing is black and white, so it sits on a disc of the accent in both modes. -->
	<div
		class="relative mx-auto w-full max-w-sm before:absolute before:inset-[9%] before:rounded-full before:bg-accent-200 dark:before:bg-accent-400"
	>
		<img src={growth} alt="" width="1080" height="1080" class="relative w-full" />
	</div>
	<h1 class="mt-4 text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
		A blog that belongs to you.
	</h1>
	<div class="mt-10 flex flex-wrap justify-center gap-3">
		<Button size="lg" class="min-h-14 px-8 text-lg" onclick={() => newPost()}>
			{data.viewer ? 'New post' : 'Start writing'}
		</Button>
		{#if data.viewer}
			<Button
				size="lg"
				variant="secondary"
				class="min-h-14 px-8 text-lg"
				href={profilePath(data.viewer.handle)}
			>
				Your blog
			</Button>
		{/if}
	</div>
	{#if data.posts.length}
		<div class="mt-24 text-left"><RecentPosts posts={data.posts} /></div>
		<Button variant="secondary" class="mt-2" href="/discover">More posts</Button>
	{/if}
</div>
