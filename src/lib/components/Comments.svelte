<script lang="ts">
	import { Button, NestedComments } from '@atmo-dev/kit';
	import { socialClientInfo, socialPostUrl, type PostData } from '@atmo-dev/kit/social';
	import { DEPTH, RETRY_MS, threadGone, threadToComments, withPending } from '../comments.js';

	// Kit's `PostComments`, plus the viewer's new comments shown at once: the public AppView takes
	// a moment to index a reply, and caches threads for half a minute.
	let {
		postUri,
		oncomment,
		ongone,
		pending = []
	}: {
		postUri: string;
		oncomment?: () => void;
		/** The post was deleted: there is no thread to comment on. */
		ongone?: (uri: string) => void;
		/** The viewer's new comments on this post, newest first. */
		pending?: PostData[];
	} = $props();

	let loaded = $state<PostData[]>([]);
	let loading = $state(true);
	let errorMessage = $state<string | null>(null);
	let shown = $derived(withPending(loaded, pending));

	async function load(uri: string, signal: AbortSignal, fresh: boolean) {
		errorMessage = null;
		try {
			const res = await fetch(
				`https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(uri)}&depth=${DEPTH}${fresh ? `&_=${Date.now()}` : ''}`,
				{ signal }
			);
			if (await threadGone(res)) {
				if (!signal.aborted) {
					loaded = [];
					ongone?.(uri);
				}
				return;
			}
			if (!res.ok) throw new Error(`Failed to load comments (${res.status})`);
			const data = (await res.json()) as { thread?: { replies?: unknown[] } };
			if (!signal.aborted) loaded = threadToComments(data.thread?.replies ?? []);
		} catch (err) {
			if (signal.aborted) return;
			console.error('Comments: load failed', err);
			// Comments already shown stay; only a first load shows the error.
			if (!loaded.length) errorMessage = 'Failed to load comments';
		} finally {
			if (!signal.aborted) loading = false;
		}
	}

	$effect(() => {
		const uri = postUri;
		const controller = new AbortController();
		loading = true;
		loaded = [];
		void load(uri, controller.signal, false);
		return () => controller.abort();
	});

	// While a new comment is missing from the thread, check again, bypassing the AppView's cache.
	let waiting = $derived(shown.waiting > 0);
	$effect(() => {
		if (!waiting) return;
		const uri = postUri;
		const controller = new AbortController();
		let attempt = 0;
		let timer: ReturnType<typeof setTimeout>;
		const next = () => {
			if (attempt >= RETRY_MS.length) return;
			timer = setTimeout(async () => {
				attempt++;
				await load(uri, controller.signal, true);
				if (!controller.signal.aborted) next();
			}, RETRY_MS[attempt]);
		};
		next();
		return () => {
			controller.abort();
			clearTimeout(timer);
		};
	});

	let replyUrl = $derived(socialPostUrl(postUri));
</script>

<div>
	{#if oncomment}
		<div class="mb-4">
			<Button variant="secondary" size="sm" onclick={oncomment}>Add a comment</Button>
		</div>
	{:else if replyUrl}
		<div class="mb-4 text-sm">
			<a
				href={replyUrl}
				target="_blank"
				rel="noopener noreferrer"
				class="font-medium text-accent-600 hover:text-accent-700 dark:text-accent-400 dark:hover:text-accent-300"
			>
				Add a comment on {socialClientInfo(null).label} &rarr;
			</a>
		</div>
	{/if}

	{#if loading && !shown.comments.length}
		<p class="text-sm text-base-600 dark:text-base-400">Loading comments…</p>
	{:else if errorMessage && !shown.comments.length}
		<p class="text-sm text-base-600 dark:text-base-400">{errorMessage}</p>
	{:else if shown.comments.length === 0}
		<p class="text-sm text-base-600 dark:text-base-400">No comments yet.</p>
	{:else}
		<div class="not-prose comments-no-divider">
			<NestedComments comments={shown.comments} />
		</div>
	{/if}
</div>

<style>
	.comments-no-divider :global(> div) {
		border-top-width: 0;
	}
</style>
