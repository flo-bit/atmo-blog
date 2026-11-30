<script lang="ts">
	import { page } from '$app/state';
	import { Avatar, Button, PaletteApply } from '@atmo-dev/kit';
	import { morePosts } from '../blog.remote.js';
	import { PublicationIcon, publicationPath, type Publication } from '@atmo-dev/kit/articles';
	import Drafts from './Drafts.svelte';
	import PostList from './PostList.svelte';
	import ReportModal from './ReportModal.svelte';
	import SubscribeButton from './SubscribeButton.svelte';
	import type { ListedPost } from '../inline.js';
	import { evaluateModeration } from '../moderation.js';
	import { hostOf, imageUrl, profilePath } from '../site.js';
	import { newPost } from '../ui.svelte.js';

	let {
		data,
		home = false
	}: {
		data: {
			profile: {
				did: string;
				handle: string;
				displayName?: string;
				avatar?: string;
				labels?: string[];
			};
			owner: boolean;
			uri: string;
			publication: Publication & { labels?: string[] };
			posts: ListedPost[];
			cursor?: string;
			total: number;
			recommended: string[];
			subscribed: boolean;
		};
		/** Shown as the account's profile, being its only publication. */
		home?: boolean;
	} = $props();
	let profile = $derived(data.profile);
	let publication = $derived(data.publication);
	let rssHref = $derived(`${publicationPath(profile.handle, publication.rkey)}/rss.xml`);
	let moderation = $derived(evaluateModeration(publication.labels, profile.labels));
	/** Loaded with "Show more"; starts over when the page's own posts change. */
	let more = $derived<ListedPost[]>(data.posts && []);
	let moreRecommended = $derived<string[]>(data.posts && []);
	let posts = $derived([...data.posts, ...more]);
	let recommended = $derived([...new Set([...data.recommended, ...moreRecommended])]);
	let cursor = $derived(data.cursor);
	let loading = $state(false);
	let failed = $state(false);
	let revealed = $derived.by(() => (void publication.rkey, false));
	let reporting = $derived.by(() => (void publication.rkey, false));

	async function showMore() {
		if (loading || !cursor) return;
		loading = true;
		failed = false;
		const pagePosts = data.posts;
		try {
			const next = await morePosts({
				actor: profile.did,
				publication: publication.rkey,
				cursor
			});
			if (data.posts !== pagePosts) return;
			cursor = next.cursor;
			const seen = new Set(posts.map((post) => post.rkey));
			more = [...more, ...next.posts.filter((post) => !seen.has(post.rkey))];
			if (next.recommended?.length) {
				moreRecommended = [...moreRecommended, ...next.recommended];
			}
		} catch {
			failed = true;
		} finally {
			loading = false;
		}
	}
</script>

<svelte:head>
	<link rel="alternate" type="application/rss+xml" title={publication.name} href={rssHref} />
</svelte:head>

<PaletteApply accent={publication.theme?.accent} base={publication.theme?.base} />

<div class="mx-auto w-full max-w-2xl px-5 pt-12 pb-24 sm:px-6">
	<header class="flex flex-wrap items-center gap-x-4 gap-y-5">
		{#if publication.icon && moderation.action === 'allow'}
			<PublicationIcon
				name={publication.name}
				src={imageUrl(profile.did, publication.icon, 'thumbnail')}
				size={76}
			/>
		{/if}
		<div class="min-w-0 flex-1">
			<h1 class="text-3xl leading-tight font-semibold tracking-tight text-balance">
				{publication.name}
			</h1>
			<p class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-base-500">
				<svelte:element
					this={home ? 'span' : 'a'}
					href={home ? undefined : profilePath(profile.handle)}
					class={[
						'inline-flex items-center gap-2 rounded-sm font-medium text-base-700 dark:text-base-300',
						!home && 'hover:text-base-950 dark:hover:text-base-50'
					]}
				>
					<Avatar name={profile.displayName || profile.handle} src={profile.avatar} size={20} />
					{profile.displayName || profile.handle}
				</svelte:element>
				<span aria-hidden="true">·</span>
				<span>{data.total} {data.total === 1 ? 'post' : 'posts'}</span>
				<span aria-hidden="true">·</span>
				<a href={rssHref} class="rounded-sm hover:text-base-950 dark:hover:text-base-50">RSS</a>
				{#if publication.url}
					<span aria-hidden="true">·</span>
					<a
						href={publication.url}
						target="_blank"
						rel="noopener noreferrer"
						class="rounded-sm hover:text-base-950 dark:hover:text-base-50"
						>{hostOf(publication.url)} ↗</a
					>
				{/if}
				{#if !data.owner}
					<span aria-hidden="true">·</span>
					<button
						type="button"
						onclick={() => (reporting = true)}
						class="cursor-pointer rounded-sm hover:text-base-950 dark:hover:text-base-50"
					>
						Report
					</button>
				{/if}
			</p>
		</div>
		<div class="flex shrink-0 items-center gap-2 max-sm:w-full">
			{#if !data.owner}
				<SubscribeButton publication={data.uri} subscribed={data.subscribed} />
			{:else if !publication.url}
				<Button
					variant="secondary"
					size="sm"
					href="{publicationPath(profile.handle, publication.rkey)}/edit">Edit</Button
				>
				<Button size="sm" onclick={() => newPost(publication.rkey)}>New post</Button>
			{/if}
		</div>
	</header>
	{#if publication.description && moderation.action !== 'hide'}
		<p class="mt-5 text-lg text-pretty text-base-600 dark:text-base-400">
			{publication.description}
		</p>
	{/if}

	<div class="mt-10">
		{#if moderation.action === 'hide'}
			<section class="rounded-lg border border-base-200 p-6 dark:border-base-800">
				<h2 class="text-lg font-semibold">Content unavailable</h2>
				<p class="mt-2 text-base-600 dark:text-base-400">{moderation.reasons[0]}</p>
			</section>
		{:else if moderation.action === 'warn' && !revealed}
			<section class="rounded-lg border border-base-200 p-6 dark:border-base-800">
				<p class="text-sm font-medium text-base-500">Content warning</p>
				<p class="mt-1 text-base-600 dark:text-base-400">
					This publication is labeled: {moderation.reasons.join(', ')}.
				</p>
				<Button class="mt-4" onclick={() => (revealed = true)}>Show posts</Button>
			</section>
		{:else}
			{#if data.owner && !publication.url}
				<Drafts did={profile.did} handle={profile.handle} publication={publication.rkey} />
			{/if}
			{#if posts.length}
				<PostList
					{posts}
					handle={profile.handle}
					did={profile.did}
					author={profile.displayName || profile.handle}
					{recommended}
				/>
			{:else}
				<p class="text-base-600 dark:text-base-400">No posts yet.</p>
			{/if}
			{#if cursor}
				<div class="mt-6 text-center">
					<Button variant="secondary" {loading} onclick={showMore}>Show more</Button>
					{#if failed}<p role="alert" class="mt-2 text-sm text-base-500">
							Could not load more posts.
						</p>{/if}
				</div>
			{/if}
			{#if home && data.owner}
				<p class="mt-14 text-sm">
					<a
						href="/publication/new"
						class="rounded-sm font-medium text-accent-700 hover:underline dark:text-accent-300"
						>New publication</a
					>
				</p>
			{/if}
		{/if}
	</div>
</div>

<ReportModal bind:open={reporting} subjectUrl={page.url.href} kind="publication" />
