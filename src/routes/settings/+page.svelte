<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { Button, Checkbox } from '@atmo-dev/kit';
	import { requestPermissions } from '@svelte-atproto/oauth/client';
	import { setInline, setReadHere } from '#lib/blog.remote.js';
	import type { Inline } from '#lib/inline.js';
	import { SETTINGS_SCOPE, SETTINGS_WRITE, SITE_NAME } from '#lib/site.js';

	let { data } = $props();

	let readHere = $state(untrack(() => data.readHere));
	let inline = $state<Inline>(untrack(() => data.inline));
	let problem = $state('');

	const choices: { value: Inline; label: string; hint: string }[] = [
		{
			value: 'readers',
			label: 'Readers choose',
			hint: `Shown on ${SITE_NAME} to signed-in readers who ask for it.`
		},
		{ value: 'here', label: 'Never', hint: 'They always open on their own site.' },
		{ value: 'all', label: 'Always', hint: `Shown on ${SITE_NAME} to everyone.` }
	];

	async function save(change: () => Promise<unknown>, undo: () => void) {
		problem = '';
		try {
			await change();
		} catch {
			undo();
			problem = 'Saving failed. Try again.';
		}
	}

	function read(on: boolean) {
		const before = !on;
		readHere = on;
		void save(
			() => setReadHere({ on }),
			() => (readHere = before)
		);
	}

	function choose(value: Inline) {
		const before = inline;
		inline = value;
		void save(
			() => setInline({ inline: value }),
			() => (inline = before)
		);
	}

	/** Leaves for the account's server and comes back here. */
	const allow = () =>
		requestPermissions(SETTINGS_SCOPE, {
			requirements: [SETTINGS_WRITE],
			returnTo: page.url.pathname
		});
</script>

<div class="mx-auto w-full max-w-2xl px-5 pt-12 pb-24 sm:px-6">
	<h1 class="text-3xl font-semibold tracking-tight">Settings</h1>

	<section aria-labelledby="reading-heading" class="mt-10">
		<h2 id="reading-heading" class="text-sm font-medium text-base-500">Reading</h2>
		<label class="mt-3 flex cursor-pointer items-start gap-3">
			<Checkbox
				checked={readHere}
				onchange={(event) => read(event.currentTarget.checked)}
				class="mt-1"
			/>
			<span>
				<span class="block font-medium">Read posts from other sites here</span>
				<span class="block text-base-600 dark:text-base-400">
					Posts made elsewhere open on {SITE_NAME} when it can show them and their author allows it. Applies
					to this browser.
				</span>
			</span>
		</label>
	</section>

	{#if data.elsewhere}
		<fieldset class="mt-12">
			<legend class="text-sm font-medium text-base-500">Your posts made elsewhere</legend>
			{#if data.canSave}
				<div class="mt-3 space-y-4">
					{#each choices as choice (choice.value)}
						<label class="flex cursor-pointer items-start gap-3">
							<input
								type="radio"
								name="inline"
								value={choice.value}
								checked={inline === choice.value}
								onchange={() => choose(choice.value)}
								class="mt-1.5 size-4 shrink-0 cursor-pointer accent-accent-600"
							/>
							<span>
								<span class="block font-medium">{choice.label}</span>
								<span class="block text-base-600 dark:text-base-400">{choice.hint}</span>
							</span>
						</label>
					{/each}
				</div>
			{:else}
				<p class="mt-3 text-base-600 dark:text-base-400">
					Choosing where they are shown needs permission to save settings to your account.
				</p>
				<Button class="mt-4" variant="secondary" onclick={allow}>Allow</Button>
			{/if}
		</fieldset>
	{/if}

	{#if problem}
		<p role="alert" class="mt-8 text-sm text-red-700 dark:text-red-400">{problem}</p>
	{/if}
</div>
