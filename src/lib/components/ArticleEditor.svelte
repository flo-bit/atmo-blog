<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { Button, Select, createActorSearch } from '@atmo-dev/kit';
	import {
		ARTICLE_LIMITS,
		ArticleEditor,
		imageCid,
		imageUrls,
		parseArticleText,
		prepareArticleImage,
		publicationPath,
		type ArticleBlobRef,
		type Publication
	} from '@atmo-dev/kit/articles';
	import { publishArticle } from '../blog.remote.js';
	import {
		addImage,
		deleteDraft,
		getImages,
		localImageId,
		saveDraft,
		type Draft
	} from '../drafts.js';
	import { uploadImage } from '../images.js';
	import { imageUrl, postPath } from '../site.js';

	// The kit's article editor with this app's drafts (kept in the browser) and publishing.
	let {
		draft,
		handle,
		publications,
		stored = false,
		onstored
	}: {
		/** Where editing starts. Changes are saved under its id. */
		draft: Draft;
		handle: string;
		/** The publications a new post can go into. */
		publications: Publication[];
		/** Whether the draft is already saved in this browser. */
		stored?: boolean;
		/** After the draft is first saved. */
		onstored?: () => void;
	} = $props();

	const initial = untrack(() => draft);
	const searchActors = createActorSearch();
	let title = $state(initial.title);
	let text = $state(initial.text);
	let description = $state(initial.description ?? '');
	let cover = $state(initial.cover);
	let publication = $state(initial.publication);
	let publicationName = $derived(
		publications.find((item) => item.rkey === publication)?.name ?? initial.publicationName
	);
	let saved = $state(untrack(() => stored));
	let status = $state<'idle' | 'saving' | 'publishing'>('idle');
	let problem = $state('');
	let ready = $state(false);
	let editor = $state<ReturnType<typeof ArticleEditor>>();

	/** Addresses of the images stored with the draft, by id. */
	// Read when an image is drawn, not tracked.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const local = new Map<string, string>();
	const imageSrc = (url: string) => {
		const id = localImageId(url);
		if (id) return local.get(id);
		const cid = imageCid(url);
		return cid ? imageUrl(initial.did, cid) : undefined;
	};

	onMount(async () => {
		for (const [id, blob] of await getImages(initial.id).catch(() => new Map<string, Blob>()))
			local.set(id, URL.createObjectURL(blob));
		ready = true;
	});
	let destroyed = false;
	/** Saves what a pending autosave would have, now: before leaving, nothing typed is dropped. */
	const flush = () => {
		if (timer) void write();
	};
	onDestroy(() => {
		destroyed = true;
		flush();
		for (const url of local.values()) URL.revokeObjectURL(url);
	});
	$effect(() => {
		const hidden = () => document.visibilityState === 'hidden' && flush();
		const beforeUnload = (event: BeforeUnloadEvent) => {
			if (status === 'publishing' || timer) {
				flush();
				event.preventDefault();
			}
		};
		window.addEventListener('pagehide', flush);
		window.addEventListener('beforeunload', beforeUnload);
		document.addEventListener('visibilitychange', hidden);
		return () => {
			window.removeEventListener('pagehide', flush);
			window.removeEventListener('beforeunload', beforeUnload);
			document.removeEventListener('visibilitychange', hidden);
		};
	});

	let timer: ReturnType<typeof setTimeout> | undefined;
	let writing = Promise.resolve();

	function current(): Draft {
		return {
			...initial,
			publication,
			publicationName,
			title,
			description,
			cover,
			text,
			updatedAt: Date.now()
		};
	}
	function write() {
		clearTimeout(timer);
		timer = undefined;
		const next = current();
		writing = writing
			.then(() => saveDraft(next))
			.then(() => {
				if (!saved) {
					saved = true;
					if (!destroyed) onstored?.();
				}
				if (status === 'saving') status = 'idle';
			})
			.catch(() => {
				problem = 'Could not save the draft in this browser.';
				if (status === 'saving') status = 'idle';
			});
		return writing;
	}
	function changed() {
		if (status === 'publishing') return;
		problem = '';
		status = 'saving';
		clearTimeout(timer);
		timer = setTimeout(write, 600);
	}

	/** Images stay with the draft until the post is published. */
	async function keep(file: File, kind: 'image' | 'cover'): Promise<string> {
		const blob = await prepareArticleImage(
			file,
			kind === 'cover' ? ARTICLE_LIMITS.coverBytes : ARTICLE_LIMITS.imageBytes
		);
		const id = await addImage(initial.id, blob);
		local.set(id, URL.createObjectURL(blob));
		return `local:${id}`;
	}

	async function publish() {
		if (status === 'publishing') return;
		problem = '';
		if (!title.trim()) {
			problem = 'Add a title first.';
			editor?.focusTitle();
			return;
		}
		if (text.length > ARTICLE_LIMITS.text) {
			problem = 'This post is too long to publish.';
			return;
		}
		status = 'publishing';
		try {
			await write();
			let body = text;
			const urls = imageUrls(
				parseArticleText(body, (url) => !!localImageId(url) || !!imageCid(url))
			);
			const images = await getImages(initial.id);
			const blobs: ArticleBlobRef[] = [];
			for (const id of new Set(urls.flatMap((url) => localImageId(url) ?? []))) {
				const blob = images.get(id);
				if (!blob) throw new Error('An image is missing. Add it again and retry.');
				const uploaded = await uploadImage(blob);
				blobs.push(uploaded);
				body = body.replaceAll(`local:${id}`, `cid:${uploaded.ref.$link}`);
			}
			// A cover that is already published stays; a new one is uploaded; none removes it.
			const coverId = cover ? localImageId(cover) : undefined;
			const coverBlob = coverId ? images.get(coverId) : undefined;
			if (coverId && !coverBlob) throw new Error('The cover image is missing. Add it again.');
			const { rkey } = await publishArticle({
				publication,
				rkey: initial.rkey,
				title,
				description: description.trim() || undefined,
				cover: coverBlob ? await uploadImage(coverBlob) : cover ? undefined : null,
				text: body,
				blobs
			});
			await deleteDraft(initial.id).catch(() => {});
			// A new post is offered to Bluesky next, which is what enables comments.
			await goto(
				`${postPath(initial.did, { publication, rkey })}${initial.rkey ? '' : '?share=1'}`,
				{
					invalidateAll: true
				}
			);
		} catch (error) {
			const message = (error as { body?: { message?: string } })?.body?.message;
			problem = message ?? (error instanceof Error ? error.message : 'Publishing failed.');
			status = 'idle';
		}
	}

	function exportMarkdown() {
		const frontMatter: string[] = [];
		if (title.trim()) frontMatter.push(`title: ${JSON.stringify(title.trim())}`);
		if (description.trim()) frontMatter.push(`description: ${JSON.stringify(description.trim())}`);
		const markdown = frontMatter.length ? `---\n${frontMatter.join('\n')}\n---\n\n${text}` : text;
		const slug =
			title
				.trim()
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, '-')
				.replace(/^-|-$/g, '')
				.slice(0, 60) || 'draft';
		const url = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = `${slug}.md`;
		anchor.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}

	async function discard() {
		if (!confirm(initial.rkey ? 'Discard your unpublished changes?' : 'Delete this draft?')) return;
		clearTimeout(timer);
		timer = undefined;
		await writing;
		await deleteDraft(initial.id).catch(() => {});
		await goto(
			initial.rkey
				? postPath(initial.did, { publication, rkey: initial.rkey })
				: publicationPath(handle, publication)
		);
	}
</script>

<div class="mx-auto w-full max-w-2xl flex-1 px-5 pt-6 pb-32 sm:px-6">
	<!-- Once the draft's images are known, so that none is drawn as missing. -->
	{#if ready}
		<ArticleEditor
			bind:this={editor}
			bind:title
			bind:description
			bind:text
			bind:cover
			images={{ upload: keep, src: imageSrc }}
			onchange={changed}
			placeholder="Start typing. Deep thoughts optional."
			{searchActors}
			status={status === 'saving' ? 'Saving…' : saved ? 'Saved in this browser' : ''}
			error={problem}
		>
			{#snippet leading()}
				{#if !initial.rkey && publications.length > 1}
					<Select
						bind:value={publication}
						aria-label="Publication"
						onchange={changed}
						wrapperClass="max-w-56"
					>
						{#each publications as item (item.rkey)}
							<option value={item.rkey}>{item.name}</option>
						{/each}
					</Select>
				{:else}
					<a
						href={publicationPath(handle, publication)}
						class="block truncate rounded-sm text-sm font-medium text-base-600 hover:text-base-950 dark:text-base-400 dark:hover:text-base-50"
						>{publicationName}</a
					>
				{/if}
			{/snippet}
			{#snippet actions()}
				{#if title.trim() || text.trim()}
					<Button variant="ghost" size="sm" onclick={exportMarkdown}>Export .md</Button>
				{/if}
				{#if saved}
					<Button variant="ghost" size="sm" onclick={discard}>
						{initial.rkey ? 'Discard changes' : 'Delete draft'}
					</Button>
				{/if}
				<Button size="sm" loading={status === 'publishing'} onclick={publish}>
					{initial.rkey ? 'Update' : 'Publish'}
				</Button>
			{/snippet}
		</ArticleEditor>
	{/if}
</div>
