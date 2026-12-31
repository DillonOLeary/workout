import type { LedgerCommand } from '$lib/domain/commands';
import { currentState } from '$lib/domain/decider';
import type { Zone } from '$lib/domain/day';
import type { LedgerEvent } from '$lib/domain/events';
import { fmtDate, goalLabel, loadUnit, practiceLabel, setsLine } from '$lib/domain/labels';
import { loadOf, measureFor, type Measure } from '$lib/domain/measure';
import { DEFAULT_REST, PRACTICES, exerciseNamed, routineTitle, type Exercise, type Plan } from '$lib/domain/plan';
import { SHIPPED_PLANS } from '$lib/domain/plans';
import { suggest, type Suggestion } from '$lib/domain/progression';
import { goals, historyFor, practicesOn, sessionMiles, sessionSummaryOf, type SessionView } from '$lib/domain/projections';
import { roundsFor, weekProgress } from '$lib/domain/week';

// What the MCP tools share: their shape, how one refuses, and the few views more than one of them answers with.

/** What a tool reads: the stream, the clock, and the zone its days are in. */
export type ReadContext = { events: LedgerEvent[]; now: number; tz: Zone };
/** What a writing tool has besides: commands through the decider in one append, and the stream as it stands after — a rule's "no" throws a Refusal. */
export type WriteContext = ReadContext & { execute: (commands: LedgerCommand[]) => Promise<LedgerEvent[]> };

/** What the model is told of a tool. */
export type ToolSpec = {
	name: string;
	description: string;
	inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
};
type Args = Record<string, unknown>;
/** A tool that only reads: it is never handed a way to write. */
export type ReadTool = ToolSpec & { run: (args: Args, ctx: ReadContext) => unknown };
/** A tool that writes; `destructive` when it takes something away. */
export type WriteTool = ToolSpec & { destructive?: true; run: (args: Args, ctx: WriteContext) => Promise<unknown> };

/** A call that cannot be done as asked: the model is told why, as a tool result it can act on. */
export class Refusal extends Error {}

/** A routine's title under the plan it was done on, or its key when no plan knows it. */
export const titleOf = (plan: string, routine: string) => routineTitle(SHIPPED_PLANS.find((p) => p.id === plan), routine) ?? routine;

/** Sets as the Ledger says them, then as numbers — with the unit whenever there is a load, which a bare 40 does not say. */
export const setsOf = (name: string, sets: Measure[]) => {
	const ex = SHIPPED_PLANS.map((p) => exerciseNamed(p, name)).find(Boolean);
	return { logged: setsLine(sets, ex), ...(sets.some((m) => loadOf(m) > 0) ? { unit: loadUnit(ex) } : {}), sets };
};

/** A `YYYY-MM-DD` argument as the `dayOf` day it names; null when it was not given. */
export function dayArg(v: unknown, name: string): number | null {
	if (v === undefined || v === null || v === '') return null;
	const day = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(v) : NaN;
	if (Number.isNaN(day) || new Date(day).toISOString().slice(0, 10) !== v) throw new Refusal(`"${name}" must be a date like 2026-12-31.`);
	return day;
}
/** The routines on the menu, switched on or not: a retired one is only a name for old sessions. */
export const menu = (plan: Plan) => Object.keys(plan.routineInfo).filter((r) => !plan.routineInfo[r].retired);
/** The workout a routine would be dealt as now: a circuit with its rounds. */
export function workoutOf(events: LedgerEvent[], plan: Plan, routine: string) {
	const rounds = roundsFor(events, plan, routine);
	return { routine, ...(rounds !== undefined ? { rounds } : {}) };
}
/** Each practice: on or off, the goal set for it, and while it is on where its week stands. */
export function practices(events: LedgerEvent[], plan: Plan, now: number, tz: Zone) {
	const on = practicesOn(events);
	const asked = goals(events);
	return PRACTICES.map((id) => {
		const goal = asked[id];
		const cycle = on.includes(id) ? plan.cycles.find((c) => c.id === id) : undefined;
		const week = cycle && weekProgress(events, plan, cycle, now, tz);
		return { practice: practiceLabel(id), on: on.includes(id), goal: goal ? goalLabel(goal) : null, ...(week ? { done: week.done, asked: week.target } : {}) };
	});
}

/** The rule's word on an exercise now — the session in progress left out, as on the floor. */
export const suggestionFor = (events: LedgerEvent[], ex: Exercise, now: number): Suggestion =>
	suggest(historyFor(events, ex.name, currentState(events).activeSession ?? undefined), ex, now);
/** The sets a suggestion comes to, as they would be logged. */
export const plannedSets = (s: Suggestion, ex: Exercise): Measure[] =>
	s.kind === 'load' ? s.sets.map((x) => measureFor(ex, { load: x.weight, count: x.reps })) : s.sets.map((x) => measureFor(ex, { load: 0, count: x.count, target: x.count }));

/** One session, as every tool answers with it. */
export const sessionOf = (s: SessionView, tz: Zone) => {
	const miles = sessionMiles(s);
	return {
		session: s.id,
		at: s.at,
		date: fmtDate(s.at, tz),
		routine: titleOf(s.plan, s.workout.routine),
		...(s.workout.rounds !== undefined ? { rounds: s.workout.rounds } : {}),
		discipline: s.discipline,
		mode: s.mode,
		finished: s.finished,
		summary: sessionSummaryOf(s),
		minutes: s.minutes,
		...(miles !== undefined ? { miles } : {}),
		exercises: s.rows.map((r) => ({ name: r.item, ...setsOf(r.item, r.sets) }))
	};
};

/** The set-up a person can change: programme, practices and rest. */
export const settingsOf = (events: LedgerEvent[], plan: Plan, now: number, tz: Zone) => ({ programme: plan.name, practices: practices(events, plan, now, tz), rest_seconds: plan.rest ?? DEFAULT_REST });
