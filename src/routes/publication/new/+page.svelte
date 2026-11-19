<script lang="ts">
	import PublicationForm from '#lib/components/PublicationForm.svelte';

	let { data } = $props();
</script>

<div class="mx-auto w-full max-w-xl px-5 pt-12 pb-24 sm:px-6">
	<h1 class="mb-8 text-3xl font-semibold tracking-tight">New publication</h1>
	{#if data.viewer}
		<PublicationForm
			did={data.viewer.did}
			handle={data.viewer.handle}
			then={data.write ? 'write' : undefined}
		/>
	{/if}
</div>
