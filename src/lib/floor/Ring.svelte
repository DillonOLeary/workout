<script lang="ts">
	import { Caption } from '$lib/ui';

	/** The clock on the stage: what is left as a draining ring, the number in it, what it counts under it. Sized from the stage around it (cqh), so a long table shrinks the ring instead of overrunning it. */
	let { value, note, frac }: { value: string; note: string; frac: number } = $props();
</script>

<div class="clock" role="timer" aria-label="{value} · {note}">
	<div class="ring">
		<svg viewBox="0 0 100 100" aria-hidden="true">
			<circle class="track" cx="50" cy="50" r="46" />
			<circle class="left" cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="100" stroke-dashoffset={100 - Math.max(0, Math.min(1, frac)) * 100} />
		</svg>
		<span class="big" class:long={value.length > 3}>{value}</span>
	</div>
	<Caption>{note}</Caption>
</div>

<style>
	.clock { display: flex; flex-direction: column; align-items: center; gap: 8px; }
	.ring { position: relative; flex: none; width: min(200px, calc(100cqh - 24px), 100cqw); aspect-ratio: 1; container-type: inline-size; display: grid; place-items: center; }
	@container (max-height: 150px) {
		.clock { flex-direction: row; gap: 14px; }
		.ring { width: calc(100cqh - 8px); }
	}
	.ring svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
	.ring circle { fill: none; stroke-width: 5; }
	.track { stroke: var(--ash); }
	.left { stroke: var(--ink); transition: stroke-dashoffset 200ms linear; }
	.big { font-family: var(--font-mono); font-weight: 800; font-size: 38cqw; line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
	.big.long { font-size: 24cqw; }
	@media (prefers-reduced-motion: reduce) { .left { transition: none; } }
</style>
