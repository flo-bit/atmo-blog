<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { Button, Icon, IconButton } from '@atmo-dev/kit';
	import { Heart } from '@sketchyicons/svelte';
	import { setRecommended } from '../blog.remote.js';
	import { ui } from '../ui.svelte.js';

	let {
		document,
		recommended = false,
		count,
		icon = false
	}: {
		/** AT URI of the post. */
		document: string;
		recommended?: boolean;
		/** Recommendations across the network, including the viewer's, when known. */
		count?: number;
		/** Only the heart. */
		icon?: boolean;
	} = $props();

	let on = $state(untrack(() => recommended));
	let busy = $state(false);
	// The count was taken with the viewer's recommendation as it was when the page loaded.
	let total = $derived(
		count === undefined ? undefined : Math.max(0, count + Number(on) - Number(recommended))
	);

	async function toggle() {
		if (!page.data.viewer) return void (ui.login = true);
		if (busy) return;
		busy = true;
		on = !on;
		try {
			await setRecommended({ document, on });
		} catch {
			on = !on;
		} finally {
			busy = false;
		}
	}
</script>

{#if icon}
	<IconButton
		label={on ? 'Recommended' : 'Recommend'}
		variant="ghost"
		aria-pressed={on}
		onclick={toggle}
		class={on ? 'text-accent-600 dark:text-accent-400' : ''}
	>
		<Icon img={Heart} size={18} fill={on ? 'currentColor' : 'none'} />
	</IconButton>
{:else}
	<Button variant={on ? 'primary' : 'secondary'} aria-pressed={on} onclick={toggle}>
		<Icon img={Heart} size={18} fill={on ? 'currentColor' : 'none'} />
		{on ? 'Recommended' : 'Recommend'}{#if total}<span class="opacity-70">{total}</span>{/if}
	</Button>
{/if}
