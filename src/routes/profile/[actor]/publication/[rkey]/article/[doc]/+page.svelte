<script lang="ts">
	import { afterNavigate, goto, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { Avatar, Button, Icon, PaletteApply } from '@atmo-dev/kit';
	import { ArticleView, PublicationIcon, imageCid, publicationPath } from '@atmo-dev/kit/articles';
	import { Share } from '@sketchyicons/svelte';
	import { deleteArticle } from '#lib/blog.remote.js';
	import Comments from '#lib/components/Comments.svelte';
	import LinkBlueskyPost from '#lib/components/LinkBlueskyPost.svelte';
	import MathStyles from '#lib/components/MathStyles.svelte';
	import RecommendButton from '#lib/components/RecommendButton.svelte';
	import ReportModal from '#lib/components/ReportModal.svelte';
	import StandardBody from '#lib/components/StandardBody.svelte';
	import { evaluateModeration } from '#lib/moderation.js';
	import { MOVED, hostOf, imageUrl, postPath, profilePath } from '#lib/site.js';
	import { COVER_SIZES, blobImage, firstImage } from '#lib/sized.js';
	import { announce, canComment, comment, composer, share } from '#lib/ui.svelte.js';

	let { data } = $props();
	let profile = $derived(data.profile);
	let article = $derived(data.article);
	let publication = $derived(data.publication);
	/** Made elsewhere and shown here; its own site is still where it lives. */
	let external = $derived(data.external);
	let site = $derived(external && article.url ? hostOf(article.url) : '');
	let author = $derived(profile.displayName || profile.handle);
	// The cover is what is seen first: it loads first.
	let cover = $derived(
		article.cover
			? blobImage(profile.did, article.cover, data.sizes[article.cover], {
					sizes: COVER_SIZES,
					loading: 'eager',
					fetchpriority: 'high'
				})
			: undefined
	);
	// Without one, the text's first image does, when it comes before much else.
	let lead = $derived(cover ? undefined : firstImage(data.content));
	let moderation = $derived(
		evaluateModeration(data.recordLabels, publication.labels, profile.labels)
	);
	// Reset per-article UI state when SvelteKit reuses this route component across articles.
	let deleting = $derived.by(() => (void article.rkey, false));
	let problem = $derived.by(() => (void article.rkey, ''));
	let revealed = $derived.by(() => (void article.rkey, false));
	let reporting = $derived.by(() => (void article.rkey, false));
	// Arrived from the former short address: the mark has done its work once the page is here.
	afterNavigate(() => {
		if (!page.url.searchParams.has(MOVED)) return;
		const clean = new URL(page.url.href);
		clean.searchParams.delete(MOVED);
		replaceState(clean, page.state);
	});

	let hasMath = $derived(Object.keys(data.math).length > 0);

	// The Bluesky post was deleted: no comments, and its author may post again.
	let goneUri = $state('');
	let gone = $derived(!!article.bskyPost && goneUri === article.bskyPost);

	// Offered once right after publishing, and when coming back from allowing it.
	let offered = '';
	$effect(() => {
		if (!data.owner || external || (article.bskyPost && !gone)) return;
		if (!page.url.searchParams.has('share')) return;
		if (offered === article.rkey) return;
		offered = article.rkey;
		announce(profile.did, article);
	});

	const imageSrc = (url: string) => {
		const cid = imageCid(url);
		if (!cid || !data.images.includes(cid)) return undefined;
		return blobImage(
			profile.did,
			cid,
			data.sizes[cid],
			url === lead ? { loading: 'eager', fetchpriority: 'high' } : {}
		);
	};

	async function remove() {
		if (deleting || !confirm(`Delete “${article.title}”? This cannot be undone.`)) return;
		deleting = true;
		problem = '';
		try {
			await deleteArticle({ rkey: article.rkey });
			await goto(publicationPath(profile.handle, publication.rkey), { invalidateAll: true });
		} catch (error) {
			const message = (error as { body?: { message?: string } })?.body?.message;
			problem = message ?? (error instanceof Error ? error.message : 'Deleting failed. Try again.');
			deleting = false;
		}
	}
</script>

<svelte:head>
	{#if external}<link rel="canonical" href={article.url} />
	{:else}<link rel="site.standard.document" href={data.uri} />{/if}
	<meta property="article:published_time" content={article.publishedAt} />
</svelte:head>

<PaletteApply accent={publication.theme?.accent} base={publication.theme?.base} />

<div class="mx-auto w-full max-w-2xl px-5 pt-12 pb-24 sm:px-6">
	{#if moderation.action === 'hide'}
		<section class="rounded-lg border border-base-200 p-6 dark:border-base-800">
			<h1 class="text-xl font-semibold">Content unavailable</h1>
			<p class="mt-2 text-base-600 dark:text-base-400">{moderation.reasons[0]}</p>
		</section>
	{:else if moderation.action === 'warn' && !revealed}
		<section class="rounded-lg border border-base-200 p-6 dark:border-base-800">
			<p class="text-sm font-medium text-base-500">Content warning</p>
			<h1 class="mt-1 text-2xl font-semibold tracking-tight">{article.title}</h1>
			<p class="mt-2 text-base-600 dark:text-base-400">
				This post is labeled: {moderation.reasons.join(', ')}.
			</p>
			<div class="mt-5 flex flex-wrap items-center gap-3">
				<Button onclick={() => (revealed = true)}>Show post</Button>
				<Button variant="ghost" href={publicationPath(profile.handle, publication.rkey)}>
					Back to {publication.name}
				</Button>
			</div>
		</section>
	{:else}
		<ArticleView
			{article}
			content={data.content}
			subtitle={data.subtitle}
			{cover}
			{imageSrc}
			code={data.code}
			math={data.math}
			embedData={data.embedData}
		>
			{#snippet byline()}
				<span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
					<a
						href={publicationPath(profile.handle, publication.rkey)}
						class="inline-flex min-w-0 items-center gap-2 rounded-sm font-medium hover:underline"
					>
						{#if publication.icon}
							<PublicationIcon
								name={publication.name}
								src={imageUrl(profile.did, publication.icon, 'icon')}
								size={28}
							/>
						{/if}
						<span class="truncate">{publication.name}</span>
					</a>
					<span class="text-base-500">by</span>
					<a
						href={profilePath(profile.handle)}
						class="inline-flex min-w-0 items-center gap-2 rounded-sm font-medium hover:underline"
					>
						<Avatar name={profile.handle} src={profile.avatar} size={24} />
						<span class="truncate">{profile.handle}</span>
					</a>
				</span>
			{/snippet}
			{#snippet actions()}
				{#if external}
					<Button
						variant="secondary"
						size="sm"
						href={article.url}
						target="_blank"
						rel="noopener noreferrer">Read on {site} ↗</Button
					>
				{:else if data.owner}
					<Button variant="secondary" size="sm" href="{postPath(profile.did, article)}/edit"
						>Edit</Button
					>
					<Button variant="ghost" size="sm" loading={deleting} onclick={remove}>Delete</Button>
				{/if}
			{/snippet}
			{#if external}
				{#if external.incomplete}
					<p class="mb-8 text-sm text-base-500">
						Parts of this post only show on
						<a
							href={article.url}
							target="_blank"
							rel="noopener noreferrer"
							class="rounded-sm underline underline-offset-2 hover:text-base-950 dark:hover:text-base-50"
							>{site}</a
						>.
					</p>
				{/if}
				<StandardBody
					document={external.document}
					baseUrl={article.url}
					sizes={data.sizes}
					lead={cover ? undefined : external.lead}
					math={data.math}
					code={data.code}
				/>
			{/if}
		</ArticleView>
		{#if problem}
			<p role="alert" class="mt-3 text-sm text-red-700 dark:text-red-400">{problem}</p>
		{/if}

		<div class="mt-14 flex flex-wrap items-center gap-3">
			<RecommendButton
				document={data.uri}
				recommended={data.recommended}
				count={data.recommendCount}
			/>
			<Button variant="secondary" onclick={() => share(profile.did, article)}>
				<Icon img={Share} size={18} />Share
			</Button>
			{#if data.owner && !external && (!article.bskyPost || gone)}
				<Button variant="ghost" onclick={() => announce(profile.did, article)}>
					Post on Bluesky to enable comments
				</Button>
				{#key article.rkey}<LinkBlueskyPost rkey={article.rkey} />{/key}
			{/if}
			{#if !data.owner}
				<Button
					variant="ghost"
					size="sm"
					class="ml-auto text-base-500"
					onclick={() => (reporting = true)}>Report</Button
				>
			{/if}
		</div>

		{#if article.bskyPost && !gone}
			<section aria-labelledby="comments-heading" class="mt-14">
				<h2 id="comments-heading" class="mb-4 text-xl font-semibold tracking-tight">Comments</h2>
				{#if data.owner && !external}
					<div class="-mt-2 mb-4 flex flex-wrap items-center gap-2">
						{#key article.rkey}
							<LinkBlueskyPost rkey={article.rkey} linked={article.bskyPost} />
						{/key}
					</div>
				{/if}
				<Comments
					postUri={article.bskyPost}
					oncomment={canComment(article) ? () => comment(article, author) : undefined}
					pending={composer.comments[article.bskyPost]}
					ongone={(uri) => (goneUri = uri)}
				/>
			</section>
		{/if}
	{/if}
</div>

<ReportModal bind:open={reporting} subjectUrl={data.canonical ?? page.url.href} kind="post" />

{#if hasMath}<MathStyles />{/if}
