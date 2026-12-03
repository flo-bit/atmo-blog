<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Button, Input } from '@atmo-dev/kit';
	import { socialPostUrl } from '@atmo-dev/kit/social';
	import { linkBlueskyPost } from '../blog.remote.js';

	// For the author: use a Bluesky post they already made for the comments, change it, or
	// take it away again. Only the note in the blog post changes, never the Bluesky post.
	let {
		rkey,
		linked
	}: {
		/** Of the blog post. */
		rkey: string;
		/** The Bluesky post whose replies are the comments now, as an at-URI. */
		linked?: string;
	} = $props();

	const id = $props.id();
	let open = $state(false);
	let value = $state('');
	let busy = $state<'link' | 'remove'>();
	let problem = $state('');
	let field = $state<HTMLInputElement | null>(null);
	let linkedUrl = $derived(linked ? socialPostUrl(linked) : undefined);

	$effect(() => {
		if (open) field?.focus();
	});

	async function run(kind: 'link' | 'remove', post?: string) {
		if (busy) return;
		busy = kind;
		problem = '';
		try {
			await linkBlueskyPost({ rkey, post });
			await invalidateAll();
			open = false;
			value = '';
		} catch (error) {
			problem =
				(error as { body?: { message?: string } })?.body?.message ?? 'Saving failed. Try again.';
		} finally {
			busy = undefined;
		}
	}

	function remove() {
		if (confirm('Remove the comments from this post? Your Bluesky post stays as it is.'))
			void run('remove');
	}
</script>

{#if open}
	<form
		class="flex w-full flex-wrap items-center gap-2"
		onsubmit={(event) => {
			event.preventDefault();
			if (value.trim()) void run('link', value);
		}}
	>
		<label for="{id}-post" class="sr-only">Link to your Bluesky post</label>
		<Input
			id="{id}-post"
			bind:ref={field}
			bind:value
			placeholder="https://bsky.app/profile/…/post/…"
			autocomplete="off"
			spellcheck={false}
			aria-invalid={problem ? true : undefined}
			aria-describedby={problem ? `${id}-problem` : undefined}
			class="min-w-0 flex-1 basis-64"
		/>
		<Button type="submit" size="sm" loading={busy === 'link'} disabled={!value.trim()}>
			Use this post
		</Button>
		<Button
			variant="ghost"
			size="sm"
			onclick={() => {
				open = false;
				problem = '';
			}}>Cancel</Button
		>
	</form>
{:else if linked}
	<p class="flex flex-wrap items-center gap-x-1 text-sm text-base-500">
		{#if linkedUrl}
			<a
				href={linkedUrl}
				target="_blank"
				rel="noopener noreferrer"
				class="mr-2 rounded-sm underline underline-offset-2 hover:text-base-950 dark:hover:text-base-50"
				>Replies to your Bluesky post</a
			>
		{/if}
		<Button variant="ghost" size="sm" onclick={() => (open = true)}>Change</Button>
		<Button variant="ghost" size="sm" loading={busy === 'remove'} onclick={remove}>Remove</Button>
	</p>
{:else}
	<Button variant="ghost" size="sm" class="text-base-500" onclick={() => (open = true)}>
		Use an existing post
	</Button>
{/if}
{#if problem}
	<p id="{id}-problem" role="alert" class="w-full text-sm text-red-700 dark:text-red-400">
		{problem}
	</p>
{/if}
