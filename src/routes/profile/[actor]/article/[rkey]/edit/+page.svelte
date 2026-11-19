<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import ArticleEditor from '#lib/components/ArticleEditor.svelte';
	import { editDraftId, getDraft, type Draft } from '#lib/drafts.js';

	let { data } = $props();
	let draft = $state<Draft>();
	let stored = $state(false);

	// Also when going from editing one post to another, which reuses the component.
	afterNavigate(async () => {
		draft = undefined;
		const did = data.profile.did;
		const id = editDraftId(did, data.article.rkey);
		// Changes left unpublished earlier come first.
		const existing = await getDraft(id).catch(() => undefined);
		stored = !!existing;
		draft = existing ?? {
			id,
			did,
			publication: data.publication.rkey,
			publicationName: data.publication.name,
			rkey: data.article.rkey,
			title: data.article.title,
			description: data.article.description,
			cover: data.article.cover ? `cid:${data.article.cover}` : undefined,
			text: data.article.text,
			updatedAt: Date.now()
		};
	});
</script>

{#if draft}
	{#key draft.id}
		<ArticleEditor
			{draft}
			{stored}
			handle={data.profile.handle}
			publications={[data.publication]}
		/>
	{/key}
{/if}
