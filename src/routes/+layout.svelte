<script lang="ts">
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { MediaQuery } from 'svelte/reactivity';
	import {
		AccountMenu,
		AtTags,
		Button,
		Icon,
		IconRail,
		LegalFooter,
		LoginDialog,
		Modal,
		PageTitle,
		createActorSearch,
		setLinkEmbeds,
		type IconRailItem
	} from '@atmo-dev/kit';
	import { BookOpen, Compass, House, LogIn, Settings, SquarePen } from '@sketchyicons/svelte';
	import { login, logout } from '@svelte-atproto/oauth/client';
	import { legalFooterLinks } from '#lib/legal.js';
	import { chosenScopes, loginPermissions } from '#lib/permissions.js';
	import { SITE_NAME, profilePath } from '#lib/site.js';
	import { composer, newPost, ui } from '#lib/ui.svelte.js';
	import { embedsFor, tileHost } from '#lib/embeds.js';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	const searchActors = createActorSearch();
	let viewer = $derived(data.viewer);
	let path = $derived(page.url.pathname);
	let title = $derived(page.error ? `${page.status} ${page.error.message}` : page.data.pageTitle);
	let ogTitle = $derived(title ? `${title} · ${SITE_NAME}` : SITE_NAME);
	let description = $derived(page.error ? undefined : page.data.pageDescription);
	let ogType = $derived(page.error ? 'website' : (page.data.ogType ?? 'website'));
	let ogImage = $derived((!page.error && page.data.ogImage) || `${page.url.origin}/og.png`);
	let ogImageAlt = $derived((!page.error && page.data.ogImageAlt) || title || SITE_NAME);
	/** The address a page names as its own, where that has to be one exact string. */
	let canonical = $derived(page.error ? undefined : page.data.canonical);
	let own = $derived(viewer ? profilePath(viewer.handle) : undefined);
	/** Reading a post: the page is the post's, and navigation steps back. */
	let reading = $derived(page.route.id === '/profile/[actor]/publication/[rkey]/article/[doc]');
	let writing = $derived(
		path.startsWith('/write/') ||
			page.route.id === '/profile/[actor]/publication/[rkey]/article/[doc]/edit'
	);

	// While reading with a mouse, the sidebar stays away until the pointer comes near it. The
	// hiding itself is CSS, so that the page arrives from the server already without it.
	let near = $state(false);
	$effect(() => {
		if (!reading || !viewer) return void (near = false);
		// Leaving takes a little more distance than arriving, so the edge does not flicker.
		const move = (event: PointerEvent) => (near = event.clientX < (near ? 200 : 120));
		const leave = () => (near = false);
		addEventListener('pointermove', move, { passive: true });
		document.documentElement.addEventListener('pointerleave', leave);
		return () => {
			removeEventListener('pointermove', move);
			document.documentElement.removeEventListener('pointerleave', leave);
		};
	});

	// A mini-app in place leaves room for the bar a phone has at the bottom; nothing stays at
	// the top of the window. It stops when the app goes to another page.
	const phone = new MediaQuery('max-width: 39.999rem');
	let bar = $derived(phone.current && (!!viewer || !reading) ? 62 : 0);
	let embeds = $derived(embedsFor({ chrome: bar, top: 0 }));
	setLinkEmbeds(() => ({ embeds }));
	beforeNavigate(({ willUnload }) => {
		if (!willUnload) void tileHost.stopAll();
	});

	const away =
		'sm:pointer-fine:-translate-x-full sm:pointer-fine:opacity-0 sm:pointer-fine:focus-within:translate-x-0 sm:pointer-fine:focus-within:opacity-100';
	let railClass = $derived(
		viewer
			? reading
				? `transition duration-200 motion-reduce:transition-none ${near ? '' : away}`
				: ''
			: // Signed out, a post has the page to itself: no sidebar, and no bar on a phone.
				reading
				? 'hidden'
				: ''
	);

	let items = $derived<IconRailItem[]>([
		{ label: 'Home', icon: House, href: '/', active: path === '/' },
		{ label: 'Discover', icon: Compass, href: '/discover', active: path === '/discover' },
		...(own
			? [
					{
						label: 'Your blog',
						icon: BookOpen,
						href: own,
						// A post's address names the account by its DID.
						active:
							path === own ||
							path.startsWith(`${own}/`) ||
							path.startsWith(`${profilePath(viewer!.did)}/`)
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
			variant: 'primary',
			// On a phone it floats above the bar instead.
			class: 'max-sm:hidden'
		}
	]);
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	{#if description}<meta name="description" content={description} />{/if}
	<meta property="og:site_name" content={SITE_NAME} />
	<meta property="og:type" content={ogType} />
	<meta property="og:title" content={ogTitle} />
	{#if description}<meta property="og:description" content={description} />{/if}
	<meta property="og:url" content={canonical ?? `${page.url.origin}${path}`} />
	{#if canonical}<link rel="canonical" href={canonical} />{/if}
	<meta property="og:image" content={ogImage} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={ogImageAlt} />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<PageTitle {title} siteName={SITE_NAME} />
<AtTags tags={page.error ? undefined : page.data.atTags} />

<a
	href="#main"
	class="sr-only fixed top-3 left-4 z-50 rounded-ui bg-base-50 p-3 text-accent-700 focus:not-sr-only sm:left-20 dark:bg-base-925 dark:text-accent-300"
	>Skip to content</a
>
<IconRail label="Site" {items} class={railClass}>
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
	class={[
		'flex min-h-dvh flex-col bg-base-50 text-base-950 outline-none dark:bg-base-925 dark:text-base-50',
		// Room for the bar a phone has.
		(viewer || !reading) && 'max-sm:pb-[calc(62px+env(safe-area-inset-bottom))]',
		// A post is centered in the window where the sidebar is away.
		reading ? viewer && 'sm:ml-18 sm:pointer-fine:ml-0' : 'sm:ml-18'
	]}
>
	{@render children()}
	{#if !writing}
		<LegalFooter links={legalFooterLinks} class="mt-auto px-5" />
	{/if}
</main>

{#if !reading && !writing}
	<Button
		aria-label="New post"
		title="New post"
		size="icon"
		onclick={() => newPost()}
		class="fixed right-4 bottom-[calc(62px+env(safe-area-inset-bottom)+0.75rem)] z-40 size-14 sm:hidden"
	>
		<Icon img={SquarePen} size={24} />
	</Button>
{/if}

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
