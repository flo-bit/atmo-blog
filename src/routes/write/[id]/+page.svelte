<script lang="ts">
	import { afterNavigate, replaceState } from '$app/navigation';
	import ArticleEditor from '#lib/components/ArticleEditor.svelte';
	import { getDraft, type Draft } from '#lib/drafts.js';

	let { data, params } = $props();
	let draft = $state<Draft>();
	let stored = $state(false);
	let missing = $state(false);

	// On arrival and on every later navigation to this route, which reuses the component:
	// "New post" while a draft is open starts a new one. Saving a draft changes the address
	// without navigating, so that does not come through here.
	afterNavigate(async () => {
		draft = undefined;
		stored = false;
		missing = false;
		const viewer = data.viewer;
		if (!viewer) return;
		if (data.publication) {
			draft = {
				id: crypto.randomUUID(),
				did: viewer.did,
				publication: data.publication.rkey,
				publicationName: data.publication.name,
				title: '',
				text: '',
				updatedAt: Date.now()
			};
			return;
		}
		const existing = await getDraft(params.id).catch(() => undefined);
		if (existing?.did === viewer.did && !existing.rkey) {
			draft = existing;
			stored = true;
		} else missing = true;
	});
</script>

{#if draft && data.viewer}
	{#key draft.id}
		<ArticleEditor
			{draft}
			{stored}
			handle={data.viewer.handle}
			publications={data.publications}
			onstored={() => replaceState(`/write/${draft!.id}`, {})}
		/>
	{/key}
{:else if missing}
	<p class="m-auto px-6 py-24 text-base-600 dark:text-base-400">
		This draft is not in this browser.
	</p>
{/if}
