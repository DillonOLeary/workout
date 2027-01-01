<script lang="ts">
	import { Caption, Stepper } from '$lib/ui';
	import type { Walk } from './walk.svelte';

	/** The two number tiles over the button: reps (or seconds) and load for a set, minutes and miles for a run being fixed. */
	let { walk }: { walk: Walk } = $props();

	let ex = $derived(walk.dialEx);
	let hold = $derived(ex?.kind === 'hold');
	let loaded = $derived(ex?.kind === 'load');
</script>

{#snippet tile(caption: string, value: string | number, label: string, onstep: (dir: 1 | -1) => void, off = false)}
	<div class="tile" class:dim={off}>
		<Caption>{caption}</Caption>
		<Stepper {value} {label} {onstep} size="bare" disabled={off || walk.clock.active} />
	</div>
{/snippet}

<div class="tiles">
	{#if walk.fixingRun}
		{@render tile('Minutes', walk.reps, 'minutes', (d) => walk.bumpReps(d))}
		{@render tile('Miles · optional', walk.miles ?? '—', 'distance', (d) => walk.bumpMiles(d))}
	{:else if ex}
		{@render tile(hold ? (walk.editing ? 'Held' : 'Seconds') : ex.side === 'reps' ? 'Reps · per side' : 'Reps', walk.reps, hold ? 'seconds' : 'reps', (d) => walk.bumpReps(d))}
		{@render tile('Load · lb', loaded ? walk.weight : '—', 'load', (d) => walk.bumpWeight(d), !loaded)}
	{/if}
</div>

<style>
	.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.tile { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 6px; background: var(--white); border: 1px solid var(--paper-3); border-radius: 14px; }
	.tile.dim { opacity: 0.35; }
</style>
