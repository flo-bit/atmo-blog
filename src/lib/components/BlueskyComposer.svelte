<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import {
		Button,
		Modal,
		PostComposerDialog,
		createActorSearch,
		type ComposerContent
	} from '@atmo-dev/kit';
	import { requestPermissions } from '@svelte-atproto/oauth/client';
	import { announceArticle, postToBluesky } from '../blog.remote.js';
	import { BLUESKY_POST, BLUESKY_POST_SCOPE } from '../site.js';
	import { pendingComment } from '../comments.js';
	import { composer } from '../ui.svelte.js';

	// The kit's composer, for the three posts this app writes: sharing a blog post, commenting
	// on one, and the author's announcement of their own.
	let { viewer }: { viewer: { handle: string; displayName?: string; avatar?: string } } = $props();

	const searchActors = createActorSearch();
	let allowed = $derived(page.data.canPost === true);
	let article = $derived(composer.article);

	/** Leaves for the account's server and comes back to offer the announcement again. */
	function allow() {
		const back = new URL(page.url.href);
		back.searchParams.set('share', '1');
		return requestPermissions(BLUESKY_POST_SCOPE, {
			requirements: [BLUESKY_POST],
			returnTo: back.pathname + back.search
		});
	}

	async function submit({ posts, languages }: ComposerContent) {
		const [post] = posts;
		const written = { text: post.text, facets: post.facets as never, languages };
		try {
			if (composer.kind === 'announce' && article) {
				await announceArticle({ rkey: article.rkey, ...written });
				await invalidateAll();
			} else {
				const created = await postToBluesky({
					...written,
					// A card the author removed is not added back.
					article: article && post.link ? { did: article.did, rkey: article.rkey } : undefined,
					reply: composer.reply && { uri: composer.reply.uri, cid: composer.reply.cid }
				});
				// Shown at once: the AppView takes a moment to have it.
				const parent = composer.reply?.uri;
				const did = page.data.viewer?.did;
				if (parent && did)
					composer.comments[parent] = [
						pendingComment({ ...viewer, did }, { ...created, ...written }),
						...(composer.comments[parent] ?? [])
					];
			}
		} catch (error) {
			throw new Error(
				(error as { body?: { message?: string } })?.body?.message ?? 'Posting failed. Try again.',
				{ cause: error }
			);
		}
		composer.posted++;
	}
</script>

{#if composer.kind === 'announce' && !allowed}
	<Modal
		bind:open={composer.open}
		title="Post on Bluesky"
		description="Replies to the post show up as comments here. This needs permission to post from your account."
	>
		<div class="flex justify-end gap-2">
			<Button variant="ghost" onclick={() => (composer.open = false)}>Not now</Button>
			<Button onclick={allow}>Allow posting</Button>
		</div>
	</Modal>
{:else}
	{#key composer.session}
		<PostComposerDialog
			bind:open={composer.open}
			title={composer.kind === 'reply'
				? 'Comment'
				: composer.kind === 'announce'
					? 'Post on Bluesky'
					: 'Share on Bluesky'}
			author={{ name: viewer.displayName || viewer.handle, avatar: viewer.avatar }}
			link={article && {
				uri: article.url,
				title: article.title,
				description: article.description,
				image: article.image
			}}
			replyTo={composer.reply && { name: composer.reply.name, text: composer.reply.text }}
			features={{
				images: false,
				video: false,
				gifs: false,
				interactions: false,
				contentWarnings: false,
				linkPreviews: false,
				drafts: false
			}}
			limits={{ posts: 1 }}
			labels={{
				placeholder: composer.kind === 'reply' ? 'Write a comment' : 'Say something (optional)',
				submit: composer.kind === 'reply' ? 'Comment' : 'Post'
			}}
			notice={composer.kind === 'reply'
				? 'Your comment will be posted on Bluesky, as a reply.'
				: 'This will be posted on Bluesky.'}
			{searchActors}
			onsubmit={submit}
		/>
	{/key}
{/if}
