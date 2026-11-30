<script lang="ts">
	import { page } from '$app/state';
	import { Avatar, Button } from '@atmo-dev/kit';
	import Drafts from '#lib/components/Drafts.svelte';
	import PublicationView from '#lib/components/PublicationView.svelte';
	import ReportModal from '#lib/components/ReportModal.svelte';
	import { evaluateModeration } from '#lib/moderation.js';
	import { PublicationIcon, publicationPath } from '@atmo-dev/kit/articles';
	import { imageUrl } from '#lib/site.js';

	let { data } = $props();
	let profile = $derived(data.profile);
	let publications = $derived(data.publications ?? []);
	let moderation = $derived(evaluateModeration(profile.labels));
	let revealed = $derived.by(() => (void profile.did, false));
	let reporting = $derived.by(() => (void profile.did, false));
</script>

{#if data.only}
	<PublicationView data={{ profile, owner: data.owner, ...data.only }} home />
{:else}
	<div class="mx-auto w-full max-w-2xl px-5 pt-12 pb-24 sm:px-6">
		<header class="flex items-center gap-4">
			<Avatar name={profile.displayName || profile.handle} src={profile.avatar} size={64} />
			<div class="min-w-0 flex-1">
				<h1 class="truncate text-2xl font-semibold tracking-tight">
					{profile.displayName || profile.handle}
				</h1>
				{#if profile.displayName}
					<p class="truncate text-base-600 dark:text-base-400">@{profile.handle}</p>
				{/if}
			</div>
			{#if data.owner && publications.length}
				<Button variant="secondary" size="sm" href="/publication/new">New publication</Button>
			{:else if !data.owner}
				<Button variant="ghost" size="sm" class="text-base-500" onclick={() => (reporting = true)}
					>Report</Button
				>
			{/if}
		</header>

		<div class="mt-12">
			{#if moderation.action === 'hide'}
				<section class="rounded-lg border border-base-200 p-6 dark:border-base-800">
					<h2 class="text-lg font-semibold">Content unavailable</h2>
					<p class="mt-2 text-base-600 dark:text-base-400">{moderation.reasons[0]}</p>
				</section>
			{:else if moderation.action === 'warn' && !revealed}
				<section class="rounded-lg border border-base-200 p-6 dark:border-base-800">
					<p class="text-sm font-medium text-base-500">Content warning</p>
					<p class="mt-1 text-base-600 dark:text-base-400">
						This account is labeled: {moderation.reasons.join(', ')}.
					</p>
					<Button class="mt-4" onclick={() => (revealed = true)}>Show blogs</Button>
				</section>
			{:else}
				{#if data.owner}<Drafts did={profile.did} handle={profile.handle} />{/if}

				{#if publications.length}
					<h2 class="text-sm font-medium text-base-500">Blogs</h2>
					<ul class="mt-3">
						{#each publications as publication (publication.rkey)}
							{@const pubMod = evaluateModeration(publication.labels)}
							{#if pubMod.action !== 'hide'}
								<li>
									<a
										href={publicationPath(profile.handle, publication.rkey)}
										class="group flex items-center gap-4 rounded-sm py-3"
									>
										<PublicationIcon
											name={publication.name}
											src={pubMod.action === 'allow' && publication.icon
												? imageUrl(profile.did, publication.icon, 'icon')
												: undefined}
											size={48}
										/>
										<div class="min-w-0 flex-1">
											<h3
												class="truncate text-xl font-semibold tracking-tight group-hover:text-accent-700 dark:group-hover:text-accent-300"
											>
												{publication.name}
											</h3>
											{#if pubMod.action === 'warn'}
												<p class="text-xs font-medium text-base-500">
													Content warning: {pubMod.reasons.join(', ')}
												</p>
											{:else if publication.description}
												<p class="truncate text-base-600 dark:text-base-400">
													{publication.description}
												</p>
											{/if}
										</div>
										<span class="shrink-0 text-sm text-base-500">
											{publication.count}
											{publication.count === 1 ? 'post' : 'posts'}
										</span>
									</a>
								</li>
							{/if}
						{/each}
					</ul>
				{:else if data.owner}
					<div class="py-16 text-center">
						<p class="text-lg font-medium">No publications yet</p>
						<p class="mt-1 text-base-600 dark:text-base-400">
							A publication is a blog. Your posts go into one.
						</p>
						<Button class="mt-6" href="/publication/new">Create a publication</Button>
					</div>
				{:else}
					<p class="text-base-600 dark:text-base-400">Nothing published here yet.</p>
				{/if}
			{/if}
		</div>
	</div>

	<ReportModal bind:open={reporting} subjectUrl={page.url.href} kind="account" />
{/if}
