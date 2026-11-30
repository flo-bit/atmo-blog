<script lang="ts">
	import PublicationForm from '#lib/components/PublicationForm.svelte';

	let { data } = $props();
</script>

<div class="mx-auto w-full max-w-xl px-5 pt-12 pb-24 sm:px-6">
	<h1 class="mb-8 text-3xl font-semibold tracking-tight">Edit publication</h1>
	{#key data.publication.rkey}
		<PublicationForm
			publication={data.publication}
			did={data.profile.did}
			handle={data.profile.handle}
			posts={data.posts}
			showInDiscover={data.showInDiscover}
		/>
	{/key}
</div>
