<script lang="ts">
	import { onMount } from 'svelte';
	import { listDrafts, type Draft } from '../drafts.js';
	import { articlePath } from '@atmo-dev/kit/articles-data';

	let {
		did,
		handle,
		publication
	}: {
		did: string;
		handle: string;
		/** Only drafts for this publication. */
		publication?: string;
	} = $props();

	let drafts = $state<Draft[]>([]);
	onMount(async () => {
		const all = await listDrafts(did).catch(() => []);
		drafts = publication ? all.filter((draft) => draft.publication === publication) : all;
	});
</script>

{#if drafts.length}
	<section aria-labelledby="drafts-heading" class="mb-10">
		<h2 id="drafts-heading" class="text-sm font-medium text-base-500">Drafts in this browser</h2>
		<ul class="mt-2">
			{#each drafts as draft (draft.id)}
				<li>
					<a
						href={draft.rkey
							? `${articlePath(handle, draft.rkey)}/edit`
							: `/write/${encodeURIComponent(draft.id)}`}
						class="flex items-baseline justify-between gap-4 rounded-sm py-1.5 hover:text-accent-700 dark:hover:text-accent-300"
					>
						<span class="min-w-0 truncate font-medium">{draft.title.trim() || 'Untitled'}</span>
						<span class="shrink-0 text-sm text-base-500">
							{draft.rkey ? 'Unpublished changes' : draft.publicationName}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}
