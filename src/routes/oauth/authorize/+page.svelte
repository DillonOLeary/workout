<script lang="ts">
	import { Note, Primary } from '$lib/ui';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<div class="consent">
	<div class="stack">
		<h1 class="wordmark">LEDGER</h1>
		<p class="ask"><strong>{data.name}</strong> wants to use your training ledger: your sessions, sets, plan and settings.</p>
		{#if data.mayWrite}
			<Note size="sm" tone="ink">Read and change lets it log, correct and remove workouts, and set your programme, practices, goals and rest. Read only lets it look.</Note>
		{:else}
			<Note size="sm" tone="ink">It cannot log, change or remove anything.</Note>
		{/if}
		<Note size="sm" tone="stone">It will send you back to {data.host}.</Note>
		<form method="POST" class="act">
			{#if data.mayWrite}<Primary type="submit" name="decision" value="write">Read and change</Primary>{/if}
			<Primary type="submit" name="decision" value="read" tone={data.mayWrite ? 'white' : 'volt'}>Read only</Primary>
			<Primary type="submit" name="decision" value="deny" tone="white">Don't allow</Primary>
		</form>
	</div>
</div>

<style>
	.consent { min-height: 100vh; display: flex; align-items: flex-start; justify-content: center; padding: 20px; padding-top: clamp(48px, 14vh, 140px); }
	.stack { width: 100%; max-width: 420px; display: flex; flex-direction: column; gap: 24px; }
	.wordmark { margin: 0; font-family: var(--font-display); font-weight: var(--weight-black); font-size: 48px; line-height: 1; letter-spacing: var(--tracking-tightish); }
	.ask { margin: 0; font-size: 17px; line-height: 1.5; color: var(--ink); }
	.act { display: flex; flex-direction: column; gap: 14px; }
</style>
