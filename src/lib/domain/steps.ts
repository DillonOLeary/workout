import { COOLDOWN_ITEM, WARMUP_ITEM, entryKey, type EntryLogged, type Workout } from './events';
import { prepLabel } from './labels';
import { isSet } from './measure';
import {
	CLASS_MINUTES,
	cooldownFor,
	exerciseNamed,
	isFlow,
	isStretchLine,
	levelsOf,
	partRestFor,
	prepSeconds,
	restFor,
	warmupFor,
	type Exercise,
	type Plan,
	type PrepItem,
	type RunEx
} from './plan';

// seconds each step costs the clock; "about N min" is their sum, rests included
const PREP_SECONDS = 75;
const SET_SECONDS = 45;
const COOLDOWN_SECONDS = 60;

type StepBase = {
	/** the entry identity — item#index */
	key: string;
	/** the group the list shows it under: 'Warm-up', an exercise name, 'Cooldown' */
	section: string;
	/** EntryLogged.item */
	item: string;
	/** EntryLogged.index */
	index: number;
	/** 'STEP 1' · 'STEP 2 · L' · 'SET 2' · 'HOLD 2 · R' · 'RUN' */
	label: string;
	/** how a warm-up or cooldown line is done */
	note?: string;
	/** what this step costs the clock, seconds */
	estimate: number;
};

/** One step the floor walks; each kind carries only what it needs, so switch on `kind`. */
export type Step = StepBase &
	(
		| { kind: 'prep'; text: string; name?: string }
		| { kind: 'timed'; text: string; name: string; seconds: number }
		| {
				kind: 'set';
				ex: Exercise;
				/** a circuit's round, from 1 */
				round?: number;
				/** the clock before this set: from when the entry `after` landed, for `seconds` */
				rest?: { after: string; seconds: number };
		  }
		| { kind: 'run'; minutes: number; ex: RunEx }
	);

/** A circuit's rounds for this workout — what it was dealt, else Level I; null for straight sets. */
export function roundsOf(plan: Plan | undefined, w: Workout): number | null {
	const levels = levelsOf(plan, w.routine);
	return levels ? (w.rounds ?? levels[0]) : null;
}

/** The routine's exercises, a circuit's each set once a round; nothing for a routine the plan doesn't have. */
export function routineExercises(plan: Plan | undefined, w: Workout): Exercise[] {
	const list = plan?.routines[w.routine] ?? [];
	const rounds = roundsOf(plan, w);
	return rounds === null ? list : list.map((ex) => ({ ...ex, sets: rounds }));
}

function prepSteps(plan: Plan, items: PrepItem[], section: string, item: string, proseSeconds: number): Step[] {
	const out: Step[] = [];
	let n = 0;
	for (const it of items) {
		if (isStretchLine(it)) {
			out.push(...exerciseSteps(plan, it));
			continue;
		}
		const note = typeof it !== 'string' && it.note ? { note: it.note } : {};
		if (typeof it === 'string' || 'reps' in it || 'text' in it) {
			n++;
			out.push({
				key: entryKey(item, n), kind: 'prep', section, item, index: n,
				label: `STEP ${n}`, text: prepLabel(it), estimate: proseSeconds, ...(typeof it === 'string' ? {} : { name: it.name }), ...note
			});
			continue;
		}
		const seconds = prepSeconds(it);
		const sides = 'seconds' in it && it.each ? [' · L', ' · R'] : [''];
		for (const side of sides) {
			n++;
			out.push({
				key: entryKey(item, n), kind: 'timed', section, item, index: n,
				label: `STEP ${n}${side}`, text: prepLabel({ name: it.name, ...('minutes' in it ? { minutes: it.minutes } : { seconds }) }),
				name: it.name, seconds, estimate: seconds, ...note
			});
		}
	}
	return out;
}

const workSeconds = (ex: Exercise) => (ex.kind === 'hold' ? ex.hi : SET_SECONDS);

/** Straight sets of one exercise; `between` is the clock before set 1, from the part before it; a flow rests nowhere. */
function exerciseSteps(plan: Plan, ex: Exercise, between?: { after: string; seconds: number }, flow = false): Step[] {
	if (ex.kind === 'run')
		return [{
			key: entryKey(ex.name, 1), kind: 'run', section: ex.name, item: ex.name, index: 1,
			label: 'RUN', minutes: ex.hi, ex, estimate: ex.hi * 60
		}];
	const out: Step[] = [];
	for (let s = 1; s <= ex.sets; s++) {
		const rest = flow ? undefined : s > 1 ? { after: entryKey(ex.name, s - 1), seconds: restFor(plan, ex) } : between;
		out.push({
			key: entryKey(ex.name, s), kind: 'set', section: ex.name, item: ex.name, index: s,
			label: `${ex.moves ? 'MOVE' : ex.kind === 'hold' ? 'HOLD' : 'SET'} ${s}${ex.side === 'sets' ? (s % 2 === 1 ? ' · L' : ' · R') : ''}`,
			ex, estimate: workSeconds(ex) + (rest?.seconds ?? 0), ...(rest ? { rest } : {})
		});
	}
	return out;
}

/** A circuit, round by round: every exercise once, straight through, and the part's rest before the next round. */
function circuitSteps(exercises: Exercise[], rounds: number, rest: number | undefined): Step[] {
	const out: Step[] = [];
	const last = exercises[exercises.length - 1];
	for (let r = 1; r <= rounds; r++)
		exercises.forEach((ex, k) => {
			const before = k === 0 && r > 1 && rest ? { after: entryKey(last.name, r - 1), seconds: rest } : undefined;
			out.push({
				key: entryKey(ex.name, r), kind: 'set', section: `Round ${r}`, item: ex.name, index: r, round: r,
				label: ex.name, ex, estimate: workSeconds(ex) + (before?.seconds ?? 0), ...(before ? { rest: before } : {})
			});
		});
	return out;
}

/** The whole workout in order — warm-up, exercises, cooldown; `extra` is exercises added on the floor by name, each a section after the plan's own, once. */
export function sessionSteps(plan: Plan | undefined, w: Workout, extra: string[] = []): Step[] {
	if (!plan || !plan.routines[w.routine]) return [];
	const out: Step[] = prepSteps(plan, warmupFor(plan, w.routine), WARMUP_ITEM, WARMUP_ITEM, PREP_SECONDS);
	const exercises = routineExercises(plan, w);
	const rounds = roundsOf(plan, w);
	const flow = isFlow(plan, w.routine);
	const between = flow ? undefined : partRestFor(plan, w.routine);
	if (rounds !== null) out.push(...circuitSteps(exercises, rounds, between));
	else
		exercises.forEach((ex, k) => {
			const prev = exercises[k - 1];
			const after = prev && prev.kind !== 'run' && between ? { after: entryKey(prev.name, prev.sets), seconds: between } : undefined;
			out.push(...exerciseSteps(plan, ex, after, flow));
		});
	out.push(...prepSteps(plan, cooldownFor(plan, w.routine), COOLDOWN_ITEM, COOLDOWN_ITEM, COOLDOWN_SECONDS));
	const have = new Set(out.map((s) => s.section));
	for (const name of extra) {
		const ex = exerciseNamed(plan, name);
		if (!ex || have.has(ex.name)) continue;
		have.add(ex.name);
		out.push(...exerciseSteps(plan, ex));
	}
	return out;
}

/** "about N min" — from the steps themselves, so it is the number you'd argue with. */
export function estimateMinutes(steps: Step[], from = 0): number {
	let t = 0;
	for (let k = Math.max(0, from); k < steps.length; k++) t += steps[k].estimate;
	return Math.round(t / 60);
}

/** About how long a workout takes: its steps' estimate, or a class's usual length. */
export const workoutMinutes = (plan: Plan, w: Workout): number => (plan.routines[w.routine] ? estimateMinutes(sessionSteps(plan, w)) : CLASS_MINUTES);

/** One logged entry's data. */
export type Entry = EntryLogged['data'];

/** Exercises this session logged that its routine and cooldown don't cover — handed back as `extra` so a reload keeps the section. */
export function loggedOutside(plan: Plan | undefined, w: Workout, entries: Entry[]): string[] {
	const planned = new Set(sessionSteps(plan, w).flatMap((s) => (s.kind === 'set' ? [s.ex.name] : [])));
	const out: string[] = [];
	for (const e of entries) {
		if (!isSet(e.measure) || planned.has(e.item) || out.includes(e.item)) continue;
		if (exerciseNamed(plan, e.item)) out.push(e.item);
	}
	return out;
}

/** Where a session stands: the step keys behind you, the index of the first step that is neither logged nor skipped, and how many sets have landed. */
export type Progress = {
	done: Set<string>;
	current: number;
	sets: number;
};

/** When the rest before this set ends, from the local timestamp of the entry it counts from; null when nothing times it or that entry was never logged. */
export function restUntil(step: Step, entries: Entry[]): number | null {
	if (step.kind !== 'set' || !step.rest) return null;
	const { after, seconds } = step.rest;
	const prev = entries.find((e) => entryKey(e.item, e.index) === after);
	return prev ? Date.parse(prev.at) + seconds * 1000 : null;
}

/** When a run's clock started: the previous step's entry, else the session itself. */
export function runStart(steps: Step[], i: number, entries: Entry[], sessionAt: string): number {
	for (let k = i - 1; k >= 0; k--) {
		const s = steps[k];
		const e = entries.find((x) => x.item === s.item && x.index === s.index);
		if (e) return Date.parse(e.at);
	}
	return Date.parse(sessionAt);
}

/** Where a session stands, from its entries — `skipped` are step keys you passed over on the floor: nothing is written for them, the order just walks on. */
export function sessionProgress(steps: Step[], entries: Entry[], skipped: ReadonlySet<string> = new Set()): Progress {
	const logged = new Set(entries.map((e) => entryKey(e.item, e.index)));
	const done = new Set<string>();
	for (const s of steps) if (logged.has(s.key)) done.add(s.key);
	let current = steps.findIndex((s) => !done.has(s.key) && !skipped.has(s.key));
	if (current < 0) current = steps.length;
	return { done, current, sets: entries.filter((e) => isSet(e.measure)).length };
}

/** One part of the session map: where it starts, how many steps it has, how many are behind you and how many you skipped, and where a tap lands — its first open step, else its first. */
export type Section = { name: string; first: number; land: number; steps: number; done: number; skipped: number };

/** The session as its parts in walking order, a part's steps together wherever they fall — what the map lists and ‹ / › jump between. */
export function sessionSections(steps: Step[], done: Set<string>, skipped: ReadonlySet<string> = new Set()): Section[] {
	const out: Section[] = [];
	steps.forEach((s, i) => {
		let sec = out.find((x) => x.name === s.section);
		if (!sec) out.push((sec = { name: s.section, first: i, land: -1, steps: 0, done: 0, skipped: 0 }));
		sec.steps++;
		if (done.has(s.key)) sec.done++;
		else if (skipped.has(s.key)) sec.skipped++;
		else if (sec.land < 0) sec.land = i;
	});
	for (const sec of out) if (sec.land < 0) sec.land = sec.first;
	return out;
}

/** A step as a sentence names it: "Goblet Squat · set 2" · "Plank · hold 1" · "Squats · round 2" · "the run" · "warm-up · step 1". */
export function stepName(s: Step): string {
	if (s.kind === 'set') return `${s.ex.name} · ${s.round ? 'round' : s.ex.kind === 'hold' ? 'hold' : 'set'} ${s.index}`;
	if (s.kind === 'run') return 'the run';
	return `${s.section.toLowerCase()} · step ${s.index}`;
}

/** A circuit's rounds, from its steps; 0 for straight sets. */
export const roundCount = (steps: Step[]): number => steps.reduce((n, s) => (s.kind === 'set' && s.round ? Math.max(n, s.round) : n), 0);

/**
 * What a skip from step `i` covers: the rest of that item within its part — on set 1 the whole exercise, a warm-up's remaining lines,
 * and in a circuit's round only that exercise, never the ones after it. Steps already done stay; undo passes no `done` and takes the span back.
 */
export function skipSpan(steps: Step[], i: number, done: ReadonlySet<string> = new Set()): string[] {
	const s = steps[i];
	if (!s) return [];
	return steps.filter((x, k) => k >= i && x.section === s.section && x.item === s.item && !done.has(x.key)).map((x) => x.key);
}

/** the second side of a two-sided hold or drill — the figure turns round for it */
export const onSecondSide = (s: Step | undefined): boolean => !!s && s.label.endsWith(' · R');

/** what a session counts: moves once anything in it keeps moving, holds when everything is held, sets otherwise */
export function setWord(steps: Step[]): 'Move' | 'Hold' | 'Set' {
	const all = steps.flatMap((s) => (s.kind === 'set' ? [s.ex] : []));
	return !all.every((e) => e.kind === 'hold') ? 'Set' : all.some((e) => e.moves) ? 'Move' : 'Hold';
}

/** "Set 4/20" · "Hold 3/9" · "Move 3/8" · "Round 2/5" · "Warm-up 2/3" · "Run" · "Done" — sets count across the session, a round of a circuit, a prep step within its section. */
export function positionLabel(i: number, steps: Step[]): string {
	const s = steps[i];
	if (!s) return 'Done';
	if (s.kind === 'run') return 'Run';
	if (s.kind === 'set' && s.round) return `Round ${s.round}/${roundCount(steps)}`;
	if (s.kind === 'set') {
		const sets = steps.filter((x) => x.kind === 'set');
		return `${setWord(steps)} ${sets.indexOf(s) + 1}/${sets.length}`;
	}
	const peers = steps.filter((x) => x.section === s.section);
	return `${s.section} ${peers.indexOf(s) + 1}/${peers.length}`;
}
