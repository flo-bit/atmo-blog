<script lang="ts">
	import PublicationView from '#lib/components/PublicationView.svelte';

	let { data } = $props();
</script>

<svelte:head>
	{#if !data.publication.url}<link rel="site.standard.publication" href={data.uri} />{/if}
</svelte:head>

<PublicationView {data} />
