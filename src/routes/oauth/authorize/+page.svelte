<script lang="ts">
	import { Note, Primary } from '$lib/ui';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<div class="consent">
	<div class="stack">
		<h1 class="wordmark">LEDGER</h1>
		<p class="ask"><strong>{data.name}</strong> wants to read your training ledger: your sessions, sets and the week's plan.</p>
		<Note size="sm" tone="stone">It will send you back to {data.host}. It cannot log, change or remove anything.</Note>
		<form method="POST" class="act">
			<Primary type="submit" name="decision" value="allow">Allow</Primary>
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
