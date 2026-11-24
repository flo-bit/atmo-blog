<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Avatar, Button, Icon, PaletteApply, PostComments } from '@atmo-dev/kit';
	import {
		ArticleView,
		PublicationIcon,
		articlePath,
		imageCid,
		publicationPath
	} from '@atmo-dev/kit/articles';
	import { Share } from '@sketchyicons/svelte';
	import { deleteArticle } from '#lib/blog.remote.js';
	import MathStyles from '#lib/components/MathStyles.svelte';
	import RecommendButton from '#lib/components/RecommendButton.svelte';
	import StandardBody from '#lib/components/StandardBody.svelte';
	import { hostOf, imageUrl, profilePath } from '#lib/site.js';
	import { announce, canComment, comment, composer, share } from '#lib/ui.svelte.js';

	let { data } = $props();
	let profile = $derived(data.profile);
	let article = $derived(data.article);
	let publication = $derived(data.publication);
	/** Made elsewhere and shown here; its own site is still where it lives. */
	let external = $derived(data.external);
	let site = $derived(external && article.url ? hostOf(article.url) : '');
	let author = $derived(profile.displayName || profile.handle);
	let cover = $derived(article.cover ? imageUrl(profile.did, article.cover) : undefined);
	let deleting = $state(false);
	let hasMath = $derived(Object.keys(data.math).length > 0);
	let problem = $state('');

	// Offered once right after publishing, and when coming back from allowing it.
	let offered = '';
	$effect(() => {
		if (!data.owner || external || article.bskyPost || !page.url.searchParams.has('share')) return;
		if (offered === article.rkey) return;
		offered = article.rkey;
		announce(profile.did, article);
	});

	const imageSrc = (url: string) => {
		const cid = imageCid(url);
		return cid && data.images.includes(cid) ? imageUrl(profile.did, cid) : undefined;
	};

	async function remove() {
		if (deleting || !confirm(`Delete “${article.title}”? This cannot be undone.`)) return;
		deleting = true;
		problem = '';
		try {
			await deleteArticle({ rkey: article.rkey });
			await goto(publicationPath(profile.handle, publication.rkey), { invalidateAll: true });
		} catch {
			problem = 'Deleting failed. Try again.';
			deleting = false;
		}
	}
</script>

<svelte:head>
	{#if external}<link rel="canonical" href={article.url} />
	{:else}<link rel="site.standard.document" href={data.uri} />{/if}
	<meta property="og:type" content="article" />
	<meta property="og:title" content={article.title} />
	{#if article.description}<meta property="og:description" content={article.description} />{/if}
	<meta property="article:published_time" content={article.publishedAt} />
</svelte:head>

<PaletteApply accent={publication.theme?.accent} base={publication.theme?.base} />

<div class="mx-auto w-full max-w-2xl px-5 pt-12 pb-24 sm:px-6">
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
				<Button
					variant="secondary"
					size="sm"
					href="{articlePath(profile.handle, article.rkey)}/edit">Edit</Button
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
			<StandardBody document={external.document} math={data.math} code={data.code} />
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
		{#if data.owner && !external && !article.bskyPost}
			<Button variant="ghost" onclick={() => announce(profile.did, article)}>
				Post on Bluesky to enable comments
			</Button>
		{/if}
	</div>

	{#if article.bskyPost}
		<section aria-labelledby="comments-heading" class="mt-14">
			<h2 id="comments-heading" class="mb-4 text-xl font-semibold tracking-tight">Comments</h2>
			<PostComments
				postUri={article.bskyPost}
				oncomment={canComment(article) ? () => comment(article, author) : undefined}
				refresh={composer.posted}
			/>
		</section>
	{/if}
</div>

{#if hasMath}<MathStyles />{/if}
