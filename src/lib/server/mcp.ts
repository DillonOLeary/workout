import type { LedgerEvent } from '$lib/domain/events';
import { dayOf, type Zone } from '$lib/domain/day';
import { currentState } from '$lib/domain/decider';
import { doseLabel, fmtDate, goalLabel, levelLine, loadHint, loadUnit, practiceLabel, prepLabel, setsLine, weekChangeLine } from '$lib/domain/labels';
import { loadOf, measureFor, type Measure } from '$lib/domain/measure';
import { suggest } from '$lib/domain/progression';
import { currentPlan, goals, historyFor, practicesOn, projectSessions, sessionSummaryOf, weekChanges, weekStrip } from '$lib/domain/projections';
import { DEFAULT_REST, PRACTICES, cooldownFor, cueFor, exerciseNamed, levelsOf, restFor, routineTitle, warmupFor, type Exercise, type Plan } from '$lib/domain/plan';
import { DEFAULT_PROGRAMMES, SHIPPED_PLANS } from '$lib/domain/plans';
import { routineExercises, workoutMinutes } from '$lib/domain/steps';
import { queue, roundsFor, weekProgress, weekTally } from '$lib/domain/week';

// The MCP server Duet talks to: JSON-RPC over one POST (the Streamable HTTP transport, answering in plain JSON, no stream, no session).
// Read-only for now — every tool is a projection of the same stream the screens fold. `now`, the zone and the events come in; this module does no I/O.

/** Protocol versions this server speaks, newest first; a client asking for another gets the newest. */
const VERSIONS = ['2025-06-18', '2025-03-26'];

/** A JSON-RPC message as it arrives. */
export type RpcRequest = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
/** A JSON-RPC answer. */
export type RpcResponse = { jsonrpc: '2.0'; id: string | number | null } & ({ result: unknown } | { error: { code: number; message: string } });
/** What a tool call needs from the request: the stream, read once and only if a tool asks, the clock, and the zone its days are in. */
export type RpcContext = { events: () => Promise<LedgerEvent[]>; now: number; tz: Zone };

type Tool = {
	name: string;
	description: string;
	inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
	run: (args: Record<string, unknown>, events: LedgerEvent[], now: number, tz: Zone) => unknown;
};

/** An argument no answer can be made from: the model is told what was wrong, as a tool result it can act on. */
class BadArgument extends Error {}

const limitOf = (v: unknown, dflt: number, max: number) => {
	const n = Number(v);
	return Number.isInteger(n) && n > 0 ? Math.min(n, max) : dflt;
};
const titleOf = (plan: string, routine: string) => routineTitle(SHIPPED_PLANS.find((p) => p.id === plan), routine) ?? routine;

/** Sets as the Ledger says them, then as numbers — with the unit whenever there is a load, which a bare 40 does not say. */
const setsOf = (name: string, sets: Measure[]) => {
	const ex = SHIPPED_PLANS.map((p) => exerciseNamed(p, name)).find(Boolean);
	return { logged: setsLine(sets, ex), ...(sets.some((m) => loadOf(m) > 0) ? { unit: loadUnit(ex) } : {}), sets };
};

/** A `YYYY-MM-DD` argument as the `dayOf` day it names; null when it was not given. */
function dayArg(v: unknown, name: string): number | null {
	if (v === undefined || v === null || v === '') return null;
	const day = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(v) : NaN;
	if (Number.isNaN(day)) throw new BadArgument(`"${name}" must be a date like 2026-12-31.`);
	return day;
}
/** The routines on the menu, switched on or not: a retired one is only a name for old sessions. */
const menu = (plan: Plan) => Object.keys(plan.routineInfo).filter((r) => !plan.routineInfo[r].retired);
/** The workout a routine would be dealt as now: a circuit with its rounds. */
function workoutOf(events: LedgerEvent[], plan: Plan, routine: string) {
	const rounds = roundsFor(events, plan, routine);
	return { routine, ...(rounds !== undefined ? { rounds } : {}) };
}
/** Each practice: on or off, the goal set for it, and while it is on where its week stands. */
function practices(events: LedgerEvent[], plan: Plan, now: number, tz: Zone) {
	const on = practicesOn(events);
	const asked = goals(events);
	return PRACTICES.map((id) => {
		const goal = asked[id];
		const cycle = on.includes(id) ? plan.cycles.find((c) => c.id === id) : undefined;
		const week = cycle && weekProgress(events, plan, cycle, now, tz);
		return { practice: practiceLabel(id), on: on.includes(id), goal: goal ? goalLabel(goal) : null, ...(week ? { done: week.done, asked: week.target } : {}) };
	});
}
/** One exercise of a workout: how it is done, and what the rule makes every set next time. */
function exerciseNext(events: LedgerEvent[], plan: Plan, ex: Exercise, now: number) {
	const s = suggest(historyFor(events, ex.name, currentState(events).activeSession ?? undefined), ex, now);
	const sets = s.kind === 'load' ? s.sets.map((x) => measureFor(ex, { load: x.weight, count: x.reps })) : s.sets.map((x) => measureFor(ex, { load: 0, count: x.count }));
	const hint = loadHint(s, ex);
	return {
		name: ex.name,
		...(s.kind === 'count' && s.variant ? { do_as: s.variant.name } : {}),
		equipment: ex.equip,
		dose: doseLabel(ex),
		...(ex.kind === 'run' ? {} : { next: setsLine(sets, ex), ...(ex.kind === 'load' ? { unit: loadUnit(ex) } : {}), rest_seconds: restFor(plan, ex) }),
		...(hint ? { change: hint } : {}),
		...(ex.note ? { how: ex.note } : {}),
		...(ex.why ? { why: ex.why } : {})
	};
}

/** Every tool, read-only. What is left out on purpose: the account id, the passkeys, and the raw stream (`/export` has it). */
export const TOOLS: Tool[] = [
	{
		name: 'recent_sessions',
		description: 'Training sessions, newest first: date, routine, discipline, a one-line summary, and every set logged. Give `from` and `to` to reach any part of the history.',
		inputSchema: {
			type: 'object',
			properties: {
				limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many sessions (default 10).' },
				from: { type: 'string', description: 'First day to include, YYYY-MM-DD.' },
				to: { type: 'string', description: 'Last day to include, YYYY-MM-DD.' }
			}
		},
		run: (args, events, _now, tz) => {
			const from = dayArg(args.from, 'from') ?? -Infinity;
			const to = dayArg(args.to, 'to') ?? Infinity;
			return projectSessions(events)
				.filter((s) => dayOf(s.at, tz) >= from && dayOf(s.at, tz) <= to)
				.slice(0, limitOf(args.limit, 10, 50))
				.map((s) => ({
					at: s.at,
					date: fmtDate(s.at, tz),
					routine: titleOf(s.plan, s.workout.routine),
					...(s.workout.rounds !== undefined ? { rounds: s.workout.rounds } : {}),
					discipline: s.discipline,
					mode: s.mode,
					finished: s.finished,
					summary: sessionSummaryOf(s),
					minutes: s.minutes,
					exercises: s.rows.map((r) => ({ name: r.item, ...setsOf(r.item, r.sets) }))
				}));
		}
	},
	{
		name: 'exercise_history',
		description:
			'Every logged session of one exercise, newest first, with each set (load and reps, or seconds held; `unit` says what a load counts). Call with no exercise to list the exercises that have history.',
		inputSchema: {
			type: 'object',
			properties: {
				exercise: { type: 'string', description: 'The exercise name as the plan calls it, e.g. "Back Squat".' },
				limit: { type: 'integer', minimum: 1, maximum: 100, description: 'How many sessions (default 20).' }
			}
		},
		run: (args, events, _now, tz) => {
			const names = [...new Set(projectSessions(events).flatMap((s) => s.rows.map((r) => r.item)))].sort();
			const asked = typeof args.exercise === 'string' ? args.exercise.trim() : '';
			// a name as the model typed it: the plan's casing wins
			const name = names.find((n) => n.toLowerCase() === asked.toLowerCase());
			if (!name) return { exercises: names, ...(asked ? { note: `No history for "${asked}".` } : {}) };
			return { exercise: name, sessions: historyFor(events, name).slice(0, limitOf(args.limit, 20, 100)).map((h) => ({ at: h.at, date: fmtDate(h.at, tz), ...setsOf(name, h.sets) })) };
		}
	},
	{
		name: 'this_week',
		description: 'Where the week stands: sessions done against what the plan asks over the trailing seven days — in all, by practice and day by day — what is behind, any session in progress, and what Today would offer next, best first.',
		inputSchema: { type: 'object', properties: {} },
		run: (_args, events, now, tz) => {
			const plan = currentPlan(events);
			const tally = weekTally(events, plan, now, tz);
			const open = projectSessions(events).find((s) => s.id === currentState(events).activeSession);
			return {
				programme: plan.name,
				done: tally.done,
				asked: tally.asked,
				behind: tally.gaps,
				practices: practices(events, plan, now, tz).filter((p) => p.on),
				days: weekStrip(events, now, tz).map((d) => ({ date: d.label, did: d.did })),
				in_progress: open ? { routine: titleOf(open.plan, open.workout.routine), at: open.at, so_far: sessionSummaryOf(open) } : null,
				next: queue(events, plan, now, tz)
					.slice(0, 5)
					.map((c) => ({ routine: c.title, discipline: c.discipline, minutes: c.minutes, due: c.due, why: c.why }))
			};
		}
	},
	{
		name: 'plan_settings',
		description:
			'How the training is set up: the gym programme (and the others on offer), which practices are on, the goal set for each, rest between sets, every routine on the menu, and when any of it was changed.',
		inputSchema: { type: 'object', properties: {} },
		run: (_args, events, now, tz) => {
			const plan = currentPlan(events);
			const about = (p: Plan) => ({ name: p.name, schedule: p.schedule, description: p.description });
			return {
				programme: about(plan),
				other_programmes: DEFAULT_PROGRAMMES.filter((p) => p.id !== plan.id).map(about),
				practices: practices(events, plan, now, tz),
				rest_seconds: plan.rest ?? DEFAULT_REST,
				routines: menu(plan).map((r) => {
					const { title, discipline, desc } = plan.routineInfo[r];
					return { routine: title, discipline, description: desc, minutes: workoutMinutes(plan, workoutOf(events, plan, r)), class: !plan.routines[r] };
				}),
				changes: weekChanges(events).map((c) => ({ date: fmtDate(c.at, tz), at: c.at, change: weekChangeLine(c, (id) => DEFAULT_PROGRAMMES.find((p) => p.id === id)?.name ?? id) }))
			};
		}
	},
	{
		name: 'workout_details',
		description:
			'One workout written out: warm-up, each exercise with how to do it and the exact sets and loads the progression rule gives next, and cooldown. Call with no routine for the one Today offers first.',
		inputSchema: { type: 'object', properties: { routine: { type: 'string', description: 'The routine’s title as plan_settings lists it, e.g. "Gym A: Squat & Row".' } } },
		run: (args, events, now, tz) => {
			const plan = currentPlan(events);
			const asked = typeof args.routine === 'string' ? args.routine.trim().toLowerCase() : '';
			const key = asked ? menu(plan).find((r) => plan.routineInfo[r].title.toLowerCase() === asked) : queue(events, plan, now, tz)[0]?.workout.routine;
			if (!key) return { routines: menu(plan).map((r) => plan.routineInfo[r].title), note: asked ? `No routine called "${args.routine}".` : 'Every practice is off, so nothing is offered.' };
			const info = plan.routineInfo[key];
			const workout = workoutOf(events, plan, key);
			const about = { routine: info.title, discipline: info.discipline, description: info.desc, minutes: workoutMinutes(plan, workout) };
			if (!plan.routines[key]) return { ...about, class: true };
			const levels = levelsOf(plan, key);
			const cue = cueFor(plan, key);
			return {
				...about,
				...(levels && workout.rounds ? { level: levelLine(levels, workout.rounds) } : {}),
				...(cue ? { cue } : {}),
				warm_up: warmupFor(plan, key).map(prepLabel),
				exercises: routineExercises(plan, workout).map((ex) => exerciseNext(events, plan, ex, now)),
				cooldown: cooldownFor(plan, key).map(prepLabel)
			};
		}
	},
	{
		name: 'monthly_totals',
		description: 'The whole history by month, newest first: how many sessions, and how many of each discipline.',
		inputSchema: { type: 'object', properties: {} },
		run: (_args, events, _now, tz) => {
			const months = new Map<string, { month: string; sessions: number; by_discipline: Record<string, number> }>();
			for (const s of projectSessions(events)) {
				const month = new Date(dayOf(s.at, tz)).toISOString().slice(0, 7);
				let m = months.get(month);
				if (!m) months.set(month, (m = { month, sessions: 0, by_discipline: {} }));
				m.sessions++;
				m.by_discipline[s.discipline] = (m.by_discipline[s.discipline] ?? 0) + 1;
			}
			return { sessions: projectSessions(events).length, months: [...months.values()] };
		}
	}
];

const ok = (id: RpcRequest['id'], result: unknown): RpcResponse => ({ jsonrpc: '2.0', id: id ?? null, result });
const fail = (id: RpcRequest['id'], code: number, message: string): RpcResponse => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/** One JSON-RPC message in, its answer out — null for a notification, which gets none. */
export async function handleRpc(msg: RpcRequest, ctx: RpcContext): Promise<RpcResponse | null> {
	if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(null, -32600, 'Invalid request');
	if (msg.id === undefined) return null;
	const params = msg.params ?? {};
	switch (msg.method) {
		case 'initialize': {
			const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
			return ok(msg.id, {
				protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
				capabilities: { tools: {} },
				serverInfo: { name: 'ledger', version: '0.1.0' },
				instructions: `Read-only access to one person’s training ledger: their sessions, sets, plan and settings. Loads are in pounds; "lb each hand" is per dumbbell. A "date" is the day in ${ctx.tz}; an "at" is UTC.`
			});
		}
		case 'ping':
			return ok(msg.id, {});
		case 'tools/list':
			return ok(msg.id, { tools: TOOLS.map(({ run: _, ...t }) => ({ ...t, annotations: { readOnlyHint: true } })) });
		case 'tools/call': {
			const tool = TOOLS.find((t) => t.name === params.name);
			if (!tool) return fail(msg.id, -32602, `Unknown tool: ${String(params.name)}`);
			const args = (params.arguments ?? {}) as Record<string, unknown>;
			let result: unknown;
			try {
				result = tool.run(args, await ctx.events(), ctx.now, ctx.tz);
			} catch (e) {
				if (e instanceof BadArgument) return ok(msg.id, { content: [{ type: 'text', text: e.message }], isError: true });
				throw e;
			}
			return ok(msg.id, { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: Array.isArray(result) ? { items: result } : result });
		}
		default:
			return fail(msg.id, -32601, `Method not found: ${msg.method}`);
	}
}
