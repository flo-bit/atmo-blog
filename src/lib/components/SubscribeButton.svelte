<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '@atmo-dev/kit';
	import { setSubscribed } from '../blog.remote.js';
	import { ui } from '../ui.svelte.js';

	let {
		publication,
		subscribed = false
	}: {
		/** AT URI of the publication. */
		publication: string;
		subscribed?: boolean;
	} = $props();

	// Resets automatically when navigating to a different publication or when server data refreshes.
	let on = $derived.by(() => (void publication, subscribed));
	let problem = $derived.by(() => (void publication, ''));
	let busy = $state(false);

	async function toggle() {
		if (!page.data.viewer) return void (ui.login = true);
		if (busy) return;
		busy = true;
		problem = '';
		on = !on;
		try {
			await setSubscribed({ publication, on });
		} catch (error) {
			on = !on;
			const message = (error as { body?: { message?: string } })?.body?.message;
			problem = message ?? 'Could not update subscription.';
		} finally {
			busy = false;
		}
	}
</script>

<div class="inline-flex items-center gap-2">
	<Button size="sm" variant={on ? 'secondary' : 'primary'} aria-pressed={on} onclick={toggle}>
		{on ? 'Subscribed' : 'Subscribe'}
	</Button>
	{#if problem}<span role="alert" class="text-xs text-red-700 dark:text-red-400">{problem}</span
		>{/if}
</div>
