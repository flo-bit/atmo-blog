<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { page } from '$app/state';
	import {
		AccountMenu,
		AtTags,
		Button,
		Icon,
		IconRail,
		LoginDialog,
		Modal,
		PageTitle,
		createActorSearch,
		setLinkEmbeds,
		type IconRailItem
	} from '@atmo-dev/kit';
	import { BookOpen, Compass, House, LogIn, Settings, SquarePen } from '@sketchyicons/svelte';
	import { login, logout } from '@svelte-atproto/oauth/client';
	import { chosenScopes, loginPermissions } from '#lib/permissions.js';
	import { SITE_NAME, profilePath } from '#lib/site.js';
	import { composer, newPost, ui } from '#lib/ui.svelte.js';
	import { linkEmbeds } from '#lib/embeds.js';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	const searchActors = createActorSearch();
	setLinkEmbeds({ embeds: linkEmbeds });
	let viewer = $derived(data.viewer);
	let path = $derived(page.url.pathname);
	let description = $derived(page.error ? undefined : page.data.pageDescription);
	let own = $derived(viewer ? profilePath(viewer.handle) : undefined);

	let items = $derived<IconRailItem[]>([
		{ label: 'Home', icon: House, href: '/', active: path === '/' },
		{ label: 'Discover', icon: Compass, href: '/discover', active: path === '/discover' },
		...(own
			? [
					{
						label: 'Your blog',
						icon: BookOpen,
						href: own,
						active: path === own || path.startsWith(`${own}/`)
					},
					{ label: 'Settings', icon: Settings, href: '/settings', active: path === '/settings' }
				]
			: []),
		{
			label: 'New post',
			icon: SquarePen,
			onclick: () => newPost(),
			active: path.startsWith('/write/'),
			primary: true,
			variant: 'primary'
		}
	]);
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	{#if description}<meta name="description" content={description} />{/if}
</svelte:head>

<PageTitle
	title={page.error ? `${page.status} ${page.error.message}` : page.data.pageTitle}
	siteName={SITE_NAME}
/>
<AtTags tags={page.error ? undefined : page.data.atTags} />

<a
	href="#main"
	class="sr-only fixed top-3 left-4 z-50 rounded-ui bg-base-50 p-3 text-accent-700 focus:not-sr-only sm:left-20 dark:bg-base-925 dark:text-accent-300"
	>Skip to content</a
>
<IconRail label="Site" {items}>
	{#snippet footer({ expanded, close })}
		{#if viewer}
			<AccountMenu
				name={viewer.displayName || viewer.handle}
				handle={viewer.handle}
				avatar={viewer.avatar}
				profileHref={profilePath(viewer.handle)}
				{expanded}
				onprofile={close}
				onsignout={() => {
					close();
					void logout();
				}}
			/>
		{:else}
			<Button
				variant="ghost"
				title="Sign in"
				onclick={() => {
					close();
					ui.login = true;
				}}
				class={expanded ? 'min-h-11 w-full justify-start gap-3 px-3 text-sm' : 'size-11 p-0'}
			>
				<Icon img={LogIn} size={22} />
				<span class={expanded ? '' : 'sr-only'}>Sign in</span>
			</Button>
		{/if}
	{/snippet}
</IconRail>

<main
	id="main"
	tabindex="-1"
	class="flex min-h-dvh flex-col bg-base-50 text-base-950 outline-none max-sm:pb-[calc(62px+env(safe-area-inset-bottom))] sm:ml-18 dark:bg-base-925 dark:text-base-50"
>
	{@render children()}
</main>

<LoginDialog
	bind:open={ui.login}
	{searchActors}
	persistRecentAccounts
	permissions={loginPermissions}
	login={async (handle, _actor, options) => {
		await login(handle, { scope: chosenScopes(options?.scopes) });
		return true;
	}}
/>

<!-- Loaded when first used, and kept: closing it must not take the dialog away mid-transition. -->
{#if viewer && composer.session}
	{#await import('#lib/components/BlueskyComposer.svelte') then { default: BlueskyComposer }}
		<BlueskyComposer {viewer} />
	{/await}
{/if}

<Modal
	bind:open={ui.createPublication}
	title="Create a publication?"
	description="A publication is a blog. Posts go into one, so you need one before you can write."
>
	<div class="flex justify-end gap-2">
		<Button variant="ghost" onclick={() => (ui.createPublication = false)}>Not now</Button>
		<Button href="/publication/new?then=write" onclick={() => (ui.createPublication = false)}>
			Create a publication
		</Button>
	</div>
</Modal>
