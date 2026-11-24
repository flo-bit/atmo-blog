<script lang="ts">
	let {
		title,
		publication,
		author,
		cover
	}: {
		title: string;
		publication: string;
		author: string;
		/** `src` keys of the cover and of its backdrop; the renderer supplies the bytes. */
		cover?: { image: string; background: string };
	} = $props();
</script>

<!-- No user text in attributes: Takumi's HTML parser ends a tag at the first `>`, even inside
     quotes, and Svelte doesn't escape `>` in attribute values. -->
<div class="relative flex h-full w-full bg-zinc-950 p-0">
	{#if cover}
		<img
			src={cover.background}
			alt=""
			class="absolute inset-0 h-full w-full bg-zinc-950"
			style="object-fit: cover; filter: blur(64px);"
			width="400"
			height="210"
		/>
		<div
			class="absolute inset-0"
			style="background: linear-gradient(190deg, rgba(9,9,11,1) 0%, rgba(9,9,11,0.9) 50%, rgba(9,9,11,0.3) 100%);"
		>
			.
		</div>
	{/if}
	<!-- `relative`: per CSS, absolute layers paint above non-positioned content. -->
	<div class="relative flex min-w-0 flex-1 flex-col justify-between p-16">
		<span class="line-clamp-1 text-3xl text-zinc-400" style="overflow: hidden; max-height: 1.3em;">
			{publication}
		</span>
		<h1
			class="{cover ? 'text-5xl' : 'text-6xl'} line-clamp-3 leading-tight font-bold text-zinc-50"
			style="overflow: hidden; word-break: break-word; max-height: 3.75em;"
		>
			{title}
		</h1>
		<span class="line-clamp-1 text-3xl text-zinc-300" style="overflow: hidden; max-height: 1.3em;">
			{author}
		</span>
	</div>
	{#if cover}
		<div class="relative flex h-full shrink-0 items-center pr-16">
			<div class="flex shrink-0 overflow-hidden rounded-3xl">
				<img
					src={cover.image}
					alt=""
					width="440"
					height="440"
					style="width: 440px; height: 440px; object-fit: cover;"
				/>
			</div>
		</div>
	{/if}
</div>
