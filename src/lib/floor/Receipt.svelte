<script lang="ts">
	import { Card } from '$lib/ui';

	/** What the session came to, a line each: a name, and what was logged under it. */
	let { lines }: { lines: { name: string; value: string }[] } = $props();
</script>

<Card pad={false}>
	<div class="receipt">
		{#each lines as l (l.name)}
			<div class="rrow"><span class="rname">{l.name}</span><span class="rval">{l.value}</span></div>
		{/each}
	</div>
</Card>

<style>
	.receipt { padding: 0 14px; }
	.rrow { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; border-top: 1px solid var(--paper-2); padding: 10px 0; font-size: 14px; }
	.rrow:first-child { border-top: none; }
	.rname { font-weight: 700; }
	.rval { font-family: var(--font-mono); font-size: 12px; color: var(--slate); text-align: right; }
</style>
