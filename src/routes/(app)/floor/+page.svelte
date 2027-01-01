<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { Caption, Note, Primary, Row, SetTable, Sheet, Slot, Title, type SetRow, type SetRowPill } from '$lib/ui';
	import { armBell } from '$lib/floor/bell';
	import { holdScreen } from '$lib/floor/wake-lock';
	import Dials from '$lib/floor/Dials.svelte';
	import Receipt from '$lib/floor/Receipt.svelte';
	import Ring from '$lib/floor/Ring.svelte';
	import { Walk } from '$lib/floor/walk.svelte';
	import { watchOnline } from '$lib/net';
	import { COOLDOWN_ITEM, WARMUP_ITEM } from '$lib/domain/events';
	import { disciplineLabel, durationLabel, firstSentence, gearLine, itemDose, levelNote, loadHint, loadShort, plannedValue, receiptLine, restOfNote, runValue, sessionNoun, setValue, setsLine } from '$lib/domain/labels';
	import { countOf, isSet, loadOf, milesOf, type Measure } from '$lib/domain/measure';
	import { cueFor, levelsOf, progresses, routineTitle, type Exercise } from '$lib/domain/plan';
	import { anySetEarned, roundsDone, type Suggestion } from '$lib/domain/progression';
	import { onSecondSide, roundsOf, routineExercises, sessionSections, setWord, stepName, type Section } from '$lib/domain/steps';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// a session's identity can't change while you're on the floor
	// svelte-ignore state_referenced_locally
	const session = data.activeSession!;
	// svelte-ignore state_referenced_locally
	const plan = data.plans.find((p) => p.id === session.plan) ?? data.plan;
	const workout = session.workout;
	const title = routineTitle(plan, workout.routine) ?? disciplineLabel(session.discipline);
	const noun = sessionNoun(session.discipline);

	// where you are, and what each press writes, is the walk's; this page finds the words and draws them
	const kept = page.url.searchParams.get('step');
	const walk = new Walk({
		session, plan, events: () => data.events,
		...(kept !== null ? { startAt: Number(kept) } : {}),
		// the URL keeps the step, so a reload lands back on it
		onstep: (i) => {
			more = false;
			replaceState(`?step=${i}`, {});
		}
	});
	const { queue, clock, flow } = walk;
	$effect(() => () => queue.dispose());
	let { entries, steps, skipped, progress, allDone, stepI, st, ex, stepDone, stepSkipped, nowStep, peeking, editing, editStep, fixingRun, dialEx, last, resting, restLeft, restTotal } = $derived(walk);

	let exercises = $derived.by(() => {
		const out: Exercise[] = [];
		for (const s of steps) if (s.kind === 'set' && !out.some((e) => e.name === s.ex.name)) out.push(s.ex);
		return out;
	});
	let more = $state(false);
	let mapOpen = $state(false);

	// the clock's ring: 56px at the least, with 16px around it once a short stage puts the caption beside it; with less room the row says the rest
	const RING_ROOM = 56 + 16;
	let stageH = $state(0);
	let ringFits = $derived(stageH >= RING_ROOM);
	let counting: number | null = null;
	$effect(() => {
		if (clock.active) counting = null;
		else if (resting) counting = walk.restEnd;
		else if (counting !== null && walk.restEnd === counting) {
			counting = null;
			walk.ring('Rest over');
		} else counting = null;
	});
	let ticking = $derived(resting || clock.active || walk.running);
	$effect(() => {
		if (!ticking) return;
		// the rest bar and a hold move by the fifth of a second; the run's clock shows whole seconds
		const t = setInterval(() => (walk.now = Date.now()), resting || clock.active ? 200 : 1000);
		return () => clearInterval(t);
	});
	let lit = $derived(!allDone && st?.kind !== 'run');
	$effect(() => (lit ? holdScreen() : undefined));
	const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

	function onpill(key: string, pill: SetRowPill) {
		const i = steps.findIndex((x) => x.key === key);
		if (pill === 'fix') walk.fix(key);
		else if (pill === 'skip') walk.skipFrom(i);
		else walk.unskipFrom(i);
	}
	let lastPress = 0;
	const debounced = () => {
		if (performance.now() - lastPress < 350) return false;
		lastPress = performance.now();
		return true;
	};
	let finishFormEl = $state<HTMLFormElement>();
	let finishing = $state(false);
	// the connection, as the browser and the queue see it: what the strip under the bar says
	let online = $state(true);
	$effect(() => watchOnline((on) => {
		online = on;
		if (on) queue.wake();
	}));
	const entriesWord = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
	let backOnline = $state(false);
	let wasOff = false;
	$effect(() => {
		const off = !online || queue.offline, left = queue.unsent;
		if (off) wasOff = true;
		else if (wasOff && left === 0) {
			wasOff = false;
			backOnline = true;
			const t = setTimeout(() => (backOnline = false), 3000);
			return () => clearTimeout(t);
		}
	});
	let netLine = $derived.by(() => {
		const n = queue.unsent;
		if (!online || queue.offline) return n ? `No connection · ${entriesWord(n)} kept on this phone — they send when you're back` : 'No connection · what you log stays on this phone until you’re back';
		if (queue.slow) return `Slow connection · sending ${entriesWord(n)}…`;
		return backOnline ? 'Back online · everything’s saved' : '';
	});
	// leaving waits for the queue: a refusal needs Retry; a dead link keeps the entries here until they send
	let toldClosed = false;
	function unsaved(leaving: string): boolean {
		const lost = queue.items.filter((p) => p.status === 'failed').length;
		if (queue.closed && lost) {
			// closed from somewhere else: nothing here can land, so it is said once, and the next press lets go
			if (toldClosed) {
				queue.discard();
				return false;
			}
			toldClosed = true;
			queue.error = `That workout was closed somewhere else, so ${entriesWord(lost)} couldn’t be saved. Press again to leave without ${lost === 1 ? 'it' : 'them'}.`;
			return true;
		}
		if (queue.anyFailed) queue.error = `An entry didn’t save — Retry it before you ${leaving}.`;
		else if (queue.unsent) queue.error = `No connection · ${entriesWord(queue.unsent)} still on this phone. They send on their own — ${leaving} once they have.`;
		else return false;
		return true;
	}
	async function finishNow() {
		finishing = true;
		await queue.drain();
		if (unsaved('finish')) {
			finishing = false;
			return;
		}
		if (queue.closed) return void goto('/', { invalidateAll: true });
		finishFormEl?.requestSubmit();
	}
	async function exitToToday() {
		await queue.drain();
		if (unsaved('leave')) return;
		await goto('/', { invalidateAll: true });
	}
	function primaryAction() {
		if (finishing || !st) return;
		armBell();
		if (editing) return walk.saveFix();
		if (allDone) return void finishNow();
		if (stepDone || stepSkipped) return walk.goTo(progress.current);
		if (flow) {
			if (clock.active) {
				clock.cancel();
				walk.live = 'Paused';
			} else if (debounced()) walk.startClock();
			return;
		}
		if (st.kind === 'prep') return walk.log({ of: 'step' });
		if (st.kind === 'run') return walk.logDialled();
		if (!debounced()) return;
		if (st.kind === 'timed' || st.ex.kind === 'hold') walk.startOrStop();
		else walk.logDialled();
	}

	// the map: every part of the session, the one on screen, and the next open step it waits on
	let sections = $derived(sessionSections(steps, progress.done, skipped));
	let secI = $derived(st ? sections.findIndex((x) => x.name === st.section) : -1);
	function jump(sec: Section) {
		mapOpen = false;
		walk.goTo(sec.land, true);
	}
	const subOf = (sec: Section) => {
		const s = steps[sec.first];
		if (s.kind === 'set' && s.round) return `${sec.steps} exercises`;
		if (s.kind === 'set' || s.kind === 'run') return itemDose(s.ex, s.kind === 'set' ? walk.plannedWeight(s.ex, 0) : 0);
		return sec.steps === 1 ? s.text : `${sec.steps} steps`;
	};
	const rightOf = (sec: Section) => {
		const n = `${sec.done} of ${sec.steps}`;
		if (sec.done + sec.skipped === sec.steps) return sec.done ? `✓ ${n}` : 'skipped';
		if (sec.name === nowStep?.section) return `now · ${n}`;
		if (sec.name === st?.section) return 'looking ›';
		return sec.done ? `${n} ›` : '›';
	};

	// the words on the screen
	let sets = $derived(steps.filter((s) => s.kind === 'set'));
	const rounds = roundsOf(plan, workout);
	let word = $derived(setWord(steps).toLowerCase());
	let pos = $derived.by(() => {
		if (!st || allDone) return 'done';
		if (st.kind === 'set' && st.round) return `round ${st.round} of ${rounds}`;
		if (st.kind === 'set') return `${word} ${sets.indexOf(st) + 1} of ${sets.length}`;
		if (st.kind === 'run') return 'run';
		const peers = steps.filter((s) => s.section === st.section);
		return `${st.section.toLowerCase()} ${peers.indexOf(st) + 1} of ${peers.length}`;
	});
	let heading = $derived(!st ? 'Done' : st.kind === 'set' ? st.ex.name : (st.kind === 'prep' || st.kind === 'timed') && st.name ? st.name : st.section);
	let cue = $derived(st?.kind === 'set' ? (st.ex.note ? firstSentence(st.ex.note) : '') : st?.kind === 'run' ? (st.ex.note ?? '') : (st?.note ?? cueFor(plan, workout.routine) ?? ''));
	let loadLine = $derived.by(() => {
		if (!ex) return '';
		if (ex.kind === 'load') {
			const s = walk.suggestionFor(ex);
			const was = last ? loadOf(last.sets[0]) : null;
			// a weight that holds moves at the top of the range: say how many reps that is
			const move = was === null ? 'first time' : walk.weight > was ? `up from ${was}` : walk.weight < was ? `down from ${was}` : `same as last time · ${ex.hi} moves it up`;
			return `${loadShort(walk.weight, ex)} · ${move}`;
		}
		if (ex.kind === 'hold') return `${walk.reps}s · ${ex.moves ? 'keep moving' : 'hold'}`;
		const s = walk.suggestionFor(ex);
		return (s.kind !== 'load' && s.variant?.name) || (gearLine(ex) ? ex.equip : 'Bodyweight');
	});
	let whyText = $derived.by(() => {
		if (!ex) return '';
		const s = walk.suggestionFor(ex);
		if (s.kind !== 'load' || s.reason === 'start') return loadHint(s, ex) ?? '';
		return `${whyLoad(s, ex)} Change it with −/+ if the rack disagrees.`;
	});
	const whyLoad = (s: Suggestion, ex: Exercise): string =>
		loadHint(s, ex) ?? (last ? `Last time set 1 was ${countOf(last.sets[0])}, under the top of ${ex.hi}. Hit ${ex.hi} today and next time goes up.` : '');
	// everything the first sentence leaves out, in the order you would ask: how, what weight, with what, what for
	let details = $derived(ex ? [ex.note ? restOfNote(ex.note) : '', whyText, gearLine(ex)].filter(Boolean) : []);
	let rows = $derived.by((): SetRow[] => {
		if (!st) return [];
		return steps.filter((s) => s.section === st.section).map((s): SetRow => {
			const cur = s.key === st.key, e = walk.entryFor(s), lp = queue.latestFor(s);
			const failed = lp?.status === 'failed', saving = !!lp && (lp.status === 'queued' || lp.status === 'inflight' || lp.status === 'waiting');
			const pending = online && !queue.offline ? 'saving…' : 'waiting';
			const label = s.label;
			const fixedNote = lp?.op === 'correct' && lp.status === 'confirmed' ? '✓ fixed' : '✓';
			const passed = !e && skipped.has(s.key);
			const skip: SetRowPill | undefined = cur && !e && !passed && !clock.active && s.kind !== 'run' ? 'skip' : undefined;
			if (s.kind !== 'set') {
				const text = s.kind === 'run' ? (e?.measure.of === 'duration' ? runValue(e.measure.minutes, e.measure.miles) : `${s.minutes} min`) : s.text;
				if (editing === s.key) return { key: s.key, label, text: runValue(walk.reps, walk.miles), state: 'fixing', right: 'editing' };
				if (passed) return { key: s.key, label, text, prose: true, state: 'skipped', right: 'skipped', pill: 'undo' };
				return { key: s.key, label, text, prose: s.kind !== 'run', state: failed ? 'failed' : saving ? 'saving' : e ? 'done' : cur ? 'now' : 'todo', right: failed ? undefined : saving ? pending : e ? '✓' : cur && clock.active ? `${clock.remaining}s` : undefined, pill: s.kind === 'run' && e && !failed && !saving ? 'fix' : skip };
			}
			if (editing === s.key) return { key: s.key, label, text: setValue(s.ex, walk.weight, walk.reps), state: 'fixing', right: 'editing' };
			if (e) return { key: s.key, label, text: setValue(s.ex, loadOf(e.measure), countOf(e.measure)), state: failed ? 'failed' : saving ? 'saving' : 'done', right: failed ? undefined : saving ? pending : fixedNote, pill: !failed && !saving ? 'fix' : undefined };
			if (passed) return { key: s.key, label, text: plannedValue(s.ex, walk.plannedWeight(s.ex, s.index - 1)), state: 'skipped', right: 'skipped', pill: 'undo' };
			if (cur && clock.running) return { key: s.key, label, text: `${clock.remaining ?? clock.running.target}s`, state: 'now' };
			// the ring is the rest; the row says it only when the ring has no room
			if (cur && resting) return { key: s.key, label, text: setValue(s.ex, walk.weight, walk.reps), state: 'now', right: ringFits ? undefined : `rest ${restLeft}s`, pill: skip };
			if (cur) return { key: s.key, label, text: setValue(s.ex, walk.weight, walk.reps), state: 'now', pill: skip };
			return { key: s.key, label, text: plannedValue(s.ex, walk.plannedWeight(s.ex, s.index - 1)), state: 'todo' };
		});
	});
	let stage = $derived.by((): { value: string; note: string; frac: number } | null => {
		if (!st || allDone) return null;
		const r = clock.running;
		if (r) {
			const left = clock.remaining ?? r.target;
			return { value: r.target >= 60 ? mmss(left * 1000) : String(left), note: `${r.kind === 'hold' ? (st.kind === 'set' && st.ex.moves ? 'Keep moving' : 'Hold') : st.kind === 'timed' ? st.name : 'Go'} · of ${durationLabel(r.target)}`, frac: left / r.target };
		}
		if (resting) return { value: String(restLeft), note: `Rest · of ${restTotal}s`, frac: restTotal ? restLeft / restTotal : 0 };
		if (st.kind === 'run' && !stepDone) return { value: mmss(walk.runElapsed), note: `Run · of ${st.minutes} min`, frac: Math.max(0, 1 - walk.runElapsed / (st.minutes * 60000)) };
		return null;
	});
	let readyLine = $derived(st?.kind === 'run' && stepDone ? (milesOf(walk.entryFor(st)?.measure ?? { of: 'step' }) === undefined ? 'Know how far it was? Tap fix to add it.' : 'Run logged.') : flow && !stepSkipped && !peeking ? 'One clock: each pose moves on by itself. Pause any time.' : stepSkipped ? 'Skipped — nothing goes in the ledger for it.' : peeking && !stepDone ? 'Log it here, or head back — the order waits.' : progress.sets === 0 && progress.current === stepI ? 'Set up, then log the first set.' : 'Ready when you are.');
	let primaryLabel = $derived.by(() => {
		if (fixingRun) return 'Save the run';
		if (editing) return `Save ${editStep?.kind === 'set' && editStep.ex.kind === 'hold' ? 'hold' : 'set'} ${editStep?.index ?? ''}`;
		if (!st) return `Finish ${noun}`;
		if (stepDone || stepSkipped) return !nowStep ? `Finish ${noun}` : nowStep.section === st.section ? 'Next' : `Next: ${nowStep.section}`;
		if (flow) return clock.active ? 'Pause' : entries.length ? 'Go on' : 'Start the flow';
		if (st.kind === 'prep') return 'Done';
		if (st.kind === 'timed') return clock.active ? 'Done early' : `Start ${durationLabel(st.seconds)}`;
		if (st.kind === 'run') return 'Stop here';
		if (st.ex.kind === 'hold') return clock.active ? 'Done early' : `Start ${walk.reps}s`;
		return st.round ? `Log ${st.ex.name.toLowerCase()}` : `Log set ${st.index}`;
	});
	let showTiles = $derived(!!editing || (st?.kind === 'set' && !stepDone && !stepSkipped && !!ex && (progresses(ex) || ex.kind === 'reps')));
	// no name: the figure stands
	let figure = $derived(!st || allDone ? undefined : st.kind === 'set' || st.kind === 'run' ? st.ex.name : st.name);

	// the receipt
	const receiptSets = (name: string): Measure[] => entries.filter((e) => e.item === name && isSet(e.measure)).sort((a, b) => a.index - b.index).map((e) => e.measure);
	const passedOver = (name: string) => steps.some((s) => s.section === name && skipped.has(s.key));
	let runMinutes = $derived(entries.reduce((n, e) => n + (e.measure.of === 'duration' ? e.measure.minutes : 0), 0));
	let runMiles = $derived(entries.map((e) => milesOf(e.measure)).find((m) => m !== undefined));
	let sessionMinutes = $derived(Math.max(1, Math.round(((entries.reduce((m, e) => Math.max(m, Date.parse(e.at)), 0) || walk.now) - Date.parse(session.at)) / 60000)));
	let receipt = $derived([
		...(runMinutes ? [{ name: title, value: runValue(runMinutes, runMiles) }] : []),
		...exercises.map((e) => {
			const done = receiptSets(e.name);
			return { name: e.name, value: done.length ? setsLine(done, e) : passedOver(e.name) ? 'skipped' : '—' };
		})
	]);
	let doneNote = $derived.by(() => {
		const up = exercises.filter((e) => e.kind === 'load' && anySetEarned(receiptSets(e.name), e)).map((e) => e.name);
		const count = `${progress.sets} ${word}${progress.sets === 1 ? '' : 's'}${runMinutes ? ` · ${runMinutes} min` : ''}.`;
		const levels = levelsOf(plan, workout.routine);
		const level = levels && rounds ? `${levelNote(levels, rounds, roundsDone(routineExercises(plan, workout), rounds, entries))} ` : '';
		return `${count} ${level}${up.length ? `${up.join(', ')} ${up.length === 1 ? 'goes' : 'go'} up next time.` : ''} ${receiptLine(sessionMinutes, entries.some((e) => e.item === WARMUP_ITEM), entries.some((e) => e.item === COOLDOWN_ITEM))}`;
	});

	function onKey(ev: KeyboardEvent) {
		if (mapOpen) return;
		if (ev.key === 'Escape' && editing) return walk.cancelFix();
		// a button in focus takes its own Enter: both at once would log a set while skipping it
		if (ev.key === 'Enter') return ev.target instanceof Element && ev.target.closest('button, a') ? undefined : primaryAction();
		if (allDone) return;
		if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
			const dir = ev.key === 'ArrowUp' ? 1 : -1;
			if (dialEx?.kind === 'load') walk.bumpWeight(dir);
			else walk.bumpReps(dir);
		}
		else if (ev.key === 'ArrowRight') walk.goTo(Math.min(steps.length - 1, stepI + 1), true);
		else if (ev.key === 'ArrowLeft') walk.goTo(Math.max(0, stepI - 1), true);
	}
</script>

<svelte:window onkeydown={onKey} />

<main class="fl">
	<div class="fl-inner">
		<header class="top">
			<button type="button" class="back" onclick={() => void exitToToday()}>‹ Today</button>
			{#if st && !allDone}
				<button type="button" class="where" aria-haspopup="dialog" onclick={() => (mapOpen = true)}><Caption tone="slate">{title}</Caption><span class="pos"><Caption tone="slate">· {pos}</Caption></span><span class="caret" aria-hidden="true">▾</span></button>
			{:else}
				<span class="where still"><Caption tone="slate">{title}</Caption><span class="pos"><Caption tone="slate">· {pos}</Caption></span></span>
			{/if}
		</header>
		<div class="bar"><span style="width: {steps.length ? (progress.current / steps.length) * 100 : 0}%"></span></div>
		{#if netLine}<div class="net" class:off={!online || queue.offline} role="status">{netLine}</div>{/if}

		{#if st && !allDone}
			{#if peeking && nowStep}
				<div class="peek">
					<span class="peeklbl">{stepI > progress.current ? 'Looking ahead' : 'Looking back'}</span>
					<button type="button" class="return" onclick={() => walk.goTo(progress.current)}>Back to {stepName(nowStep)} ›</button>
				</div>
			{/if}

			<div class="who">
				<Slot exercise={figure} size={116} flip={onSecondSide(st)} going={clock.active} />
				<div class="words">
					<Title size="md" caps as="h1">{heading}</Title>
					{#if cue}<span class="cue">{cue}</span>{/if}
					{#if ex}
						<Note size="sm" onclick={() => (more = !more)}>{loadLine} · {more ? 'less' : 'more'}</Note>
					{/if}
				</div>
			</div>
			{#if more && ex}
				<div class="more">
					{#each details as d (d)}<Note tone="ink">{d}</Note>{/each}
					{#if ex.why}<Note tone="ink"><b>What it’s for.</b> {ex.why}</Note>{/if}
				</div>
			{/if}

			<div class="table">
				<SetTable {rows} {onpill} onretry={(k) => { const s = steps.find((x) => x.key === k); if (s) queue.retry(s); }} />
				<div class="under">
					{#if secI > 0}<Note size="sm" onclick={() => jump(sections[secI - 1])}>‹ {sections[secI - 1].name}</Note>{:else}<span></span>{/if}
					{#if secI >= 0 && secI < sections.length - 1}<Note size="sm" onclick={() => jump(sections[secI + 1])}>then: {sections[secI + 1].name} ›</Note>{:else}<Note size="sm" tone="stone">then: done</Note>{/if}
				</div>
			</div>

			<div class="stage" bind:clientHeight={stageH}>
				{#if stage}
					{#if ringFits}
						<Ring {...stage} />
					{/if}
				{:else}
					<Note size="md" tone="stone">{editing ? 'Fix it, then save.' : readyLine}</Note>
				{/if}
			</div>
			<span class="sr" aria-live="polite">{walk.live}</span>

			<div class="bottom">
				{#if showTiles}<Dials {walk} />{/if}
				{#if queue.error ?? form?.message}<p class="err">{queue.error ?? form?.message}</p>{/if}
				<Primary size="lg" tone={(stepDone || stepSkipped) && !editing ? 'ink' : 'volt'} disabled={finishing} onclick={primaryAction}>{primaryLabel}</Primary>
			</div>
		{:else}
			<div class="done">
				<div class="donehead">
					<Title size="lg" caps as="h1">Done</Title>
					<Slot size={96} />
				</div>
				<Receipt lines={receipt} />
				<Note size="sm">{doneNote}{queue.syncing ? ' Saving…' : ''}</Note>
			</div>
			<div class="bottom">
				{#if queue.anyFailed}
					<p class="err">An entry didn’t save. <button type="button" class="retry" onclick={() => queue.retryAll()}>Retry</button></p>
				{:else if queue.error ?? form?.message}<p class="err">{queue.error ?? form?.message}</p>{/if}
				<Primary size="lg" tone="ink" disabled={finishing} onclick={() => void finishNow()}>{finishing ? 'Saving…' : 'Finish · write it to the ledger'}</Primary>
			</div>
		{/if}
	</div>
</main>

<Sheet open={mapOpen} {title} onclose={() => (mapOpen = false)}>
	<Note>The floor walks it in order. Tap any part to look ahead or fix one you did — the next set waits where you left it.</Note>
	<div class="map">
		{#each sections as sec (sec.name)}
			<Row label={sec.name} sub={subOf(sec)} right={rightOf(sec)} tone={sec.name === nowStep?.section ? 'now' : 'plain'} onclick={() => jump(sec)} />
		{/each}
	</div>
</Sheet>

<!-- finish goes through a real form action; its 303 makes use:enhance run invalidateAll, so Today reloads fresh events; a refusal frees the button -->
<form bind:this={finishFormEl} method="POST" action="?/finish" use:enhance={() => async ({ result, update }) => { await update(); if (result.type !== 'redirect') finishing = false; }} hidden></form>

<style>
	.fl {
		position: fixed; top: 0; left: 0; right: 0; height: 100vh; height: 100svh; z-index: 50;
		background: var(--paper); display: flex; flex-direction: column; overflow: hidden; user-select: none;
		padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
	}
	/* a short screen (an SE, landscape, both banners up) scrolls the floor rather than cutting it off; the primary stays pinned at the foot */
	.fl-inner { width: 100%; max-width: var(--content-max); margin: 0 auto; flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; padding: 10px 16px 0; gap: 10px; }
	.top { flex: none; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
	.top :global(.caption) { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.where {
		min-width: 0; min-height: 40px; display: flex; align-items: center; gap: 6px; padding: 0 4px 0 10px; background: none; border: 0; cursor: pointer; touch-action: manipulation;
		text-decoration: underline; text-underline-offset: 3px; text-decoration-color: var(--paper-3);
	}
	.where.still { cursor: default; text-decoration: none; }
	/* a long title is what gives way: where you are in it always shows */
	.pos { flex: none; }
	.where:hover { text-decoration-color: var(--ink); }
	.caret { flex: none; font-size: 12px; color: var(--ink); }
	.peek { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 6px 6px 12px; background: var(--white); border: 1.5px dashed var(--ink); border-radius: 12px; }
	.peeklbl { flex: none; font-family: var(--font-mono); font-size: 11px; font-weight: 700; letter-spacing: var(--tracking-caps); text-transform: uppercase; color: var(--ink); }
	.return {
		min-width: 0; min-height: 36px; padding: 0 12px; border: 1.5px solid var(--ink); border-radius: var(--radius-pill); background: var(--volt);
		font-family: var(--font-mono); font-size: 11px; font-weight: 700; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; touch-action: manipulation;
	}
	.return:hover { background: var(--volt-deep); }
	.back {
		flex: none; min-height: 40px; padding: 0 14px; background: var(--white); border: var(--border-w) solid var(--ink); border-radius: var(--radius-pill);
		font-family: var(--font-body); font-weight: 700; font-size: 14px; color: var(--ink); box-shadow: 0 2px 0 var(--ink); cursor: pointer; touch-action: manipulation;
	}
	.back:active { transform: translateY(1px); box-shadow: 0 1px 0 var(--ink); }
	.bar { flex: none; height: 6px; background: var(--ash); border-radius: var(--radius-pill); overflow: hidden; }
	.bar span { display: block; height: 100%; background: var(--ink); transition: width 300ms; }
	.net { flex: none; padding: 8px 12px; border-radius: 12px; background: var(--volt-light); font-family: var(--font-mono); font-size: 12px; line-height: 1.4; color: var(--ink); }
	.net.off { background: var(--ash); border: 1.5px dashed var(--stone); }
	.who { flex: none; display: flex; gap: 14px; align-items: center; }
	.words { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
	.cue { font-size: 13px; line-height: 1.4; color: var(--slate); }
	.more { flex: none; display: flex; flex-direction: column; gap: 8px; background: var(--volt-light); border-radius: 12px; padding: 10px 12px; }
	.table { flex: none; display: flex; flex-direction: column; gap: 6px; max-height: 42%; }
	.table :global(.table) { overflow-y: auto; }
	.under { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 0 2px; }
	.under :global(.note:last-child) { text-align: right; }
	.map { display: flex; flex-direction: column; }
	/* the stage takes the room the rest leaves, and the Ring sizes itself from it (cqh) */
	.stage { flex: 1 1 0; min-height: 64px; container-type: size; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 8px; padding: 4px 0; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
	.bottom { flex: none; position: sticky; bottom: 0; z-index: 1; background: var(--paper); display: flex; flex-direction: column; gap: 10px; padding-bottom: calc(14px + env(safe-area-inset-bottom)); }
	.err { margin: 0; font-family: var(--font-mono); font-size: 13px; font-weight: 700; color: var(--signal); text-align: center; }
	.retry { min-height: 40px; padding: 0 14px; background: var(--white); border: 1px solid var(--signal); border-radius: var(--radius-pill); font: inherit; color: var(--signal); cursor: pointer; }
	.done { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; overflow: auto; }
	.donehead { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
	.donehead :global(.title) { font-size: 40px; }
	@media (max-height: 640px) {
		.who :global(.slot) { --s: 72px; }
		.table { max-height: 38%; }
	}
	@media (prefers-reduced-motion: reduce) { .bar span { transition: none; } }
</style>
