<script lang="ts">
	import { DataLabel } from '@atmo-dev/kit';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<div class="w-full py-6">
	<DataLabel label={data.label} />
</div>
