<script lang="ts">
	import { untrack } from 'svelte';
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

	let on = $state(untrack(() => subscribed));
	let busy = $state(false);

	async function toggle() {
		if (!page.data.viewer) return void (ui.login = true);
		if (busy) return;
		busy = true;
		on = !on;
		try {
			await setSubscribed({ publication, on });
		} catch {
			on = !on;
		} finally {
			busy = false;
		}
	}
</script>

<Button size="sm" variant={on ? 'secondary' : 'primary'} aria-pressed={on} onclick={toggle}>
	{on ? 'Subscribed' : 'Subscribe'}
</Button>
