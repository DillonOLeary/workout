import type { LedgerEvent } from '$lib/domain/events';
import { countOf, isSet, loadOf, measureFor, milesOf, runMeasure, type Measure } from '$lib/domain/measure';
import { isFlow, type Exercise, type Plan } from '$lib/domain/plan';
import { bumpCount, bumpHeld, bumpLoad, bumpMiles, nextSet, suggest, type Suggestion } from '$lib/domain/progression';
import { historyFor, lastEntryFor, sessionEntries, type SessionView } from '$lib/domain/projections';
import { loggedOutside, restUntil, runStart, sessionProgress, sessionSteps, skipSpan, type Entry, type Step } from '$lib/domain/steps';
import { ringBell } from './bell';
import { CountdownClock, type Countdown } from './countdown.svelte';
import { EntryQueue, type QueueOp } from './entry-queue.svelte';
import { loadSkips, saveSkips } from './skips';

/** What a walk is given: the session and its plan, the stream as the page has it now, where to begin, and who to tell when the step changes. */
export type WalkOptions = {
	session: SessionView;
	plan: Plan;
	events: () => LedgerEvent[];
	/** the step the URL kept, if it kept one */
	startAt?: number;
	onstep?: (i: number) => void;
};

/**
 * A session being walked: which step is on screen, what its numbers are dialled to, and what each press writes. The page draws it and
 * holds none of it. What is worked out comes from the entries and the clock (`$derived`); what is kept is only what a person chose (`$state`).
 */
export class Walk {
	readonly session: SessionView;
	readonly plan: Plan;
	/** one clock for the whole routine: each pose's bell logs it and starts the next */
	readonly flow: boolean;
	readonly queue: EntryQueue;
	readonly clock: CountdownClock;
	readonly #events: () => LedgerEvent[];
	readonly #onstep: (i: number) => void;
	readonly #opened = Date.now();
	readonly #loads = new Map<string, Suggestion>();

	/** the step on screen */
	stepI = $state(0);
	weight = $state(0);
	reps = $state(0);
	/** how far the run being fixed went, when it is known */
	miles = $state<number | undefined>();
	/** the key of the entry being fixed */
	editing = $state<string | null>(null);
	/** a look somewhere other than the next open step; the order waits where it was left */
	peek = $state(false);
	/** the time, as the page's ticker last said it */
	now = $state(Date.now());
	/** what a screen reader is told */
	live = $state('');
	#skipList = $state<string[]>([]);

	entries = $derived.by((): Entry[] => this.queue.overlay(sessionEntries(this.#events(), this.session.id)));
	steps = $derived.by((): Step[] => sessionSteps(this.plan, this.session.workout, loggedOutside(this.plan, this.session.workout, this.entries)));
	skipped = $derived.by((): Set<string> => new Set(this.#skipList));
	progress = $derived.by(() => sessionProgress(this.steps, this.entries, this.skipped));
	allDone = $derived.by((): boolean => this.progress.current >= this.steps.length);
	st = $derived.by((): Step | undefined => this.steps[this.stepI]);
	ex = $derived.by((): Exercise | undefined => (this.st?.kind === 'set' ? this.st.ex : undefined));
	stepDone = $derived.by((): boolean => !!this.st && this.progress.done.has(this.st.key));
	stepSkipped = $derived.by((): boolean => !!this.st && !this.stepDone && this.skipped.has(this.st.key));
	/** the next open step, which the order waits on */
	nowStep = $derived.by((): Step | undefined => this.steps[this.progress.current]);
	peeking = $derived.by((): boolean => this.peek && !!this.nowStep && this.stepI !== this.progress.current);
	editStep = $derived.by((): Step | undefined => (this.editing ? this.steps.find((s) => s.key === this.editing) : undefined));
	fixingRun = $derived.by((): boolean => this.editStep?.kind === 'run');
	/** the exercise the −/+ tiles turn: the one being fixed, or the one on screen */
	dialEx = $derived.by((): Exercise | undefined => (this.editStep?.kind === 'set' ? this.editStep.ex : this.ex));
	last = $derived.by(() => (this.ex ? lastEntryFor(this.#events(), this.ex.name, this.session.id) : null));

	restEnd = $derived.by((): number | null => (this.st?.kind === 'set' && !this.stepDone && !this.stepSkipped ? restUntil(this.st, this.entries) : null));
	restLeft = $derived.by((): number => (this.restEnd !== null ? Math.max(0, Math.ceil((this.restEnd - this.now) / 1000)) : 0));
	resting = $derived.by((): boolean => this.restLeft > 0 && !this.clock.active);
	restTotal = $derived.by((): number => (this.st?.kind === 'set' ? (this.st.rest?.seconds ?? 0) : 0));
	/** a run is on the clock until it is logged */
	running = $derived.by((): boolean => this.st?.kind === 'run' && !this.stepDone);
	runElapsed = $derived.by((): number => (this.running ? Math.max(0, this.now - (runStart(this.steps, this.stepI, this.entries, this.session.at) ?? this.now)) : 0));

	/** Construct during component init: the clock's ticking effect belongs to the component. */
	constructor({ session, plan, events, startAt, onstep }: WalkOptions) {
		this.session = session;
		this.plan = plan;
		this.flow = isFlow(plan, session.workout.routine);
		this.#events = events;
		this.#onstep = onstep ?? (() => {});
		this.queue = new EntryQueue(session.id);
		this.#skipList = loadSkips(session.id);
		this.clock = new CountdownClock((done) => this.#bell(done));
		const kept = startAt !== undefined && Number.isInteger(startAt) && startAt >= 0 && startAt < this.steps.length;
		this.stepI = kept ? startAt : Math.min(this.progress.current, Math.max(0, this.steps.length - 1));
		this.#preload();
	}

	entryFor(s: Step): Entry | undefined {
		return this.entries.find((e) => e.item === s.item && e.index === s.index);
	}
	/** The rule's word on an exercise, asked once: today's sets don't move it. */
	suggestionFor(ex: Exercise): Suggestion {
		let s = this.#loads.get(ex.name);
		if (!s) this.#loads.set(ex.name, (s = suggest(historyFor(this.#events(), ex.name, this.session.id), ex, this.#opened)));
		return s;
	}
	plannedWeight(ex: Exercise, k: number): number {
		const s = this.suggestionFor(ex);
		return s.kind === 'load' ? s.sets[Math.min(k, ex.sets - 1)].weight : 0;
	}

	goTo(i: number, look = false): void {
		this.clock.cancel();
		this.editing = null;
		if (i < 0 || i >= this.steps.length) return;
		this.stepI = i;
		this.peek = look;
		this.#preload();
		this.#onstep(i);
	}
	/** the dials as the rule sets them for the step on screen */
	#preload(): void {
		const s = this.st;
		if (s?.kind !== 'set') return;
		const prior = this.entries.filter((x) => x.item === s.ex.name && x.index < s.index && isSet(x.measure)).sort((a, b) => a.index - b.index).map((x) => ({ index: x.index, measure: x.measure }));
		const next = nextSet(this.suggestionFor(s.ex), s.ex, prior, s.index - 1);
		this.weight = next.weight;
		this.reps = next.count;
		this.clock.cancel();
	}

	/** Write the step on screen, then move on within its part. */
	log(measure: Measure): void {
		const s = this.st;
		if (!s) return;
		this.#push('log', s, measure);
		const next = this.steps[this.stepI + 1];
		if (next && next.section === s.section && !this.progress.done.has(next.key) && !this.skipped.has(next.key)) this.goTo(this.stepI + 1);
	}
	/** Write the step on screen as its dials, or its clock, have it. */
	logDialled(): void {
		if (this.st?.kind === 'run') this.log(runMeasure(Math.max(1, Math.round(this.runElapsed / 60_000))));
		else if (this.st?.kind === 'set') this.log(measureFor(this.st.ex, { load: this.weight, count: this.reps }));
	}
	#push(op: QueueOp, s: Step, measure: Measure): void {
		this.now = Date.now(); // the rest clock starts from this tap, not from the last tick
		this.queue.push(op, s, measure);
		if (typeof navigator !== 'undefined') navigator.vibrate?.(12);
	}

	/** Open a logged set, or the run, on the dials. */
	fix(key: string): void {
		const s = this.steps.find((x) => x.key === key);
		const e = s && this.entryFor(s);
		if (!e || (s.kind !== 'set' && s.kind !== 'run')) return;
		this.editing = key;
		this.clock.cancel();
		this.weight = loadOf(e.measure);
		this.reps = countOf(e.measure);
		this.miles = milesOf(e.measure);
	}
	cancelFix(): void {
		this.editing = null;
		this.#preload();
	}
	saveFix(): void {
		const s = this.editStep;
		const e = s && this.entryFor(s);
		if (e && (s.kind === 'set' || s.kind === 'run')) {
			const target = e.measure.of === 'hold' ? e.measure.target : undefined;
			const m = s.kind === 'run' ? runMeasure(this.reps, this.miles) : measureFor(s.ex, { load: this.weight, count: this.reps, ...(target !== undefined ? { target } : {}) });
			if (JSON.stringify(m) !== JSON.stringify(e.measure)) this.#push('correct', s, m);
		}
		this.cancelFix();
	}

	bumpReps(dir: 1 | -1): void {
		// the clock had the run to the minute, so a fix moves by one
		if (this.fixingRun) this.reps = Math.max(1, Math.min(600, this.reps + dir));
		else if (this.dialEx && !this.clock.active) this.reps = this.editing && this.dialEx.kind === 'hold' ? Math.min(this.dialEx.hi, bumpHeld(this.dialEx, this.reps, dir)) : bumpCount(this.dialEx, this.reps, dir);
	}
	bumpWeight(dir: 1 | -1): void {
		if (this.dialEx?.kind === 'load') this.weight = bumpLoad(this.dialEx, this.weight, dir);
	}
	bumpMiles(dir: 1 | -1): void {
		this.miles = bumpMiles(this.miles, this.reps, dir);
	}

	/** Pass over what is left of this item in its part, from step `i`; nothing is written for it. */
	skipFrom(i: number): void {
		if (!this.steps[i] || this.clock.active) return;
		this.#setSkips([...this.#skipList, ...skipSpan(this.steps, i, this.progress.done)]);
		this.live = 'Skipped';
	}
	/** The same span, back in the order. */
	unskipFrom(i: number): void {
		if (!this.steps[i]) return;
		const back = new Set(skipSpan(this.steps, i));
		this.#setSkips(this.#skipList.filter((k) => !back.has(k)));
		if (i !== this.stepI) this.goTo(i, true);
	}
	#setSkips(keys: string[]): void {
		this.#skipList = [...new Set(keys)];
		saveSkips(this.session.id, this.#skipList);
	}

	/** Start the clock on the step on screen: a timed line by its seconds, a hold by the seconds dialled. */
	startClock(): void {
		if (this.st?.kind === 'timed') this.clock.start({ kind: 'timed', target: this.st.seconds });
		else if (this.st?.kind === 'set' && this.st.ex.kind === 'hold') this.clock.start({ kind: 'hold', target: this.reps, ex: this.st.ex });
	}
	/** Start it, or stop it early and keep the seconds that were done. */
	startOrStop(): void {
		const early = this.clock.dropEarly();
		if (!early) return this.startClock();
		this.log(early.done.kind === 'hold' ? measureFor(early.done.ex, { load: 0, count: early.held, target: early.done.target }) : { of: 'step' });
	}
	#bell(done: Countdown): void {
		const m: Measure = done.kind === 'hold' ? measureFor(done.ex, { load: 0, count: done.target, target: done.target }) : { of: 'step' };
		if (this.flow) return this.#flowOn(m);
		this.ring('Done');
		this.log(m);
	}
	/** the flow's bell: this pose goes in, the next open one starts at once; the last one rings */
	#flowOn(m: Measure): void {
		const s = this.st;
		if (!s) return;
		this.#push('log', s, m);
		const k = this.steps.findIndex((x, j) => j > this.stepI && !this.progress.done.has(x.key) && !this.skipped.has(x.key));
		if (k < 0) return this.ring('Done');
		this.goTo(k);
		this.startClock();
	}
	/** Sound the bell, and say why to a screen reader. */
	ring(why: string): void {
		ringBell();
		this.live = why;
	}
}
