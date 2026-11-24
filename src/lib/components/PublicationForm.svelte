<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import {
		Button,
		IconMaker,
		Input,
		Label,
		PaletteApply,
		PalettePicker,
		Textarea,
		type AccentColor,
		type BaseColor
	} from '@atmo-dev/kit';
	import {
		ARTICLE_LIMITS,
		PublicationIcon,
		prepareArticleImage,
		publicationPath,
		type Publication
	} from '@atmo-dev/kit/articles';
	import { deletePublication, savePublication } from '../blog.remote.js';
	import { uploadImage } from '../images.js';
	import { SITE_PALETTE, imageUrl, profilePath } from '../site.js';

	let {
		publication,
		did,
		handle,
		posts = 0,
		then
	}: {
		/** The publication to edit; a new one otherwise. */
		publication?: Publication;
		did: string;
		handle: string;
		/** How many posts it has, to say so before deleting. */
		posts?: number;
		/** After creating: start writing instead of showing the publication. */
		then?: 'write';
	} = $props();

	const id = $props.id();
	let name = $state(untrack(() => publication?.name ?? ''));
	let description = $state(untrack(() => publication?.description ?? ''));
	const startingTheme = untrack(() => publication?.theme ?? SITE_PALETTE);
	let accent = $state<AccentColor>(startingTheme.accent);
	let base = $state<BaseColor>(startingTheme.base);
	/** Written only when chosen: a publication that never chose keeps following the site. */
	let recolored = $derived(accent !== startingTheme.accent || base !== startingTheme.base);
	/** A newly picked icon, or `null` when the stored one was removed. */
	let icon = $state<Blob | null>();
	let preview = $state<string>();
	let picker = $state<HTMLInputElement>();
	let making = $state(false);
	let busy = $state<'save' | 'delete'>();
	let problem = $state('');

	let hasIcon = $derived(icon ? true : icon === null ? false : !!publication?.icon);
	$effect(() => {
		if (!icon) return void (preview = undefined);
		const url = URL.createObjectURL(icon);
		preview = url;
		return () => URL.revokeObjectURL(url);
	});

	async function pick() {
		const file = picker?.files?.[0];
		if (picker) picker.value = '';
		if (!file) return;
		problem = '';
		try {
			icon = await prepareArticleImage(file, ARTICLE_LIMITS.coverBytes);
		} catch (error) {
			problem = error instanceof Error ? error.message : 'Could not use this image.';
		}
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !name.trim()) return;
		busy = 'save';
		problem = '';
		try {
			const { rkey } = await savePublication({
				rkey: publication?.rkey,
				name,
				description: description.trim() ? description : undefined,
				icon: icon ? await uploadImage(icon) : (icon ?? undefined),
				theme: recolored ? { accent, base } : undefined
			});
			await goto(
				then === 'write' ? `/write/new?publication=${rkey}` : publicationPath(handle, rkey),
				{ invalidateAll: true }
			);
		} catch {
			problem = 'Saving failed. Try again.';
			busy = undefined;
		}
	}

	async function remove() {
		if (!publication || busy) return;
		const question = posts
			? `Delete “${publication.name}” and its ${posts} ${posts === 1 ? 'post' : 'posts'}? This cannot be undone.`
			: `Delete “${publication.name}”?`;
		if (!confirm(question)) return;
		busy = 'delete';
		problem = '';
		try {
			await deletePublication({ rkey: publication.rkey });
			await goto(profilePath(handle), { invalidateAll: true });
		} catch {
			problem = 'Deleting failed. Try again.';
			busy = undefined;
		}
	}
</script>

<form onsubmit={save} class="grid gap-6">
	<div class="flex items-center gap-4">
		<PublicationIcon
			name={name || '?'}
			src={preview ??
				(icon !== null && publication?.icon
					? imageUrl(did, publication.icon, 'thumbnail')
					: undefined)}
			size={72}
		/>
		<input
			bind:this={picker}
			type="file"
			accept="image/*"
			class="hidden"
			aria-label="Icon"
			onchange={pick}
		/>
		<div class="flex flex-wrap items-center gap-2">
			<Button variant="secondary" size="sm" onclick={() => (making = true)}>Make an icon</Button>
			<Button variant="secondary" size="sm" onclick={() => picker?.click()}>Upload image</Button>
			{#if hasIcon}
				<Button variant="ghost" size="sm" onclick={() => (icon = null)}>Remove</Button>
			{/if}
		</div>
	</div>
	<div class="grid gap-1.5">
		<Label for="{id}-name">Name</Label>
		<Input id="{id}-name" bind:value={name} maxlength={ARTICLE_LIMITS.name} required />
	</div>
	<div class="grid gap-1.5">
		<Label for="{id}-description">Description</Label>
		<Textarea
			id="{id}-description"
			bind:value={description}
			maxlength={ARTICLE_LIMITS.description}
			rows={3}
		/>
	</div>
	<PalettePicker bind:accent bind:base />
	{#if problem}<p role="alert" class="text-sm text-red-700 dark:text-red-400">{problem}</p>{/if}
	<div class="flex items-center gap-2">
		<Button type="submit" loading={busy === 'save'}>{publication ? 'Save' : 'Create'}</Button>
		<Button
			variant="ghost"
			href={publication ? publicationPath(handle, publication.rkey) : profilePath(handle)}
			>Cancel</Button
		>
		{#if publication}
			<Button variant="ghost" class="ml-auto" loading={busy === 'delete'} onclick={remove}>
				Delete publication
			</Button>
		{/if}
	</div>
</form>

<!-- The page wears the colors while they are chosen. -->
<PaletteApply {accent} {base} />
<IconMaker bind:open={making} onmade={(made) => (icon = made)} />
