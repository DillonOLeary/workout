import type { LedgerEvent } from '$lib/domain/events';
import type { Zone } from '$lib/domain/day';
import { fmtDate, loadUnit, setsLine } from '$lib/domain/labels';
import { loadOf, type Measure } from '$lib/domain/measure';
import { currentPlan, historyFor, projectSessions, sessionSummaryOf } from '$lib/domain/projections';
import { exerciseNamed, routineTitle } from '$lib/domain/plan';
import { SHIPPED_PLANS } from '$lib/domain/plans';
import { queue, weekTally } from '$lib/domain/week';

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

/** Every tool, read-only. */
export const TOOLS: Tool[] = [
	{
		name: 'recent_sessions',
		description: 'The most recent training sessions, newest first: date, routine, discipline, a one-line summary, and every set logged.',
		inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many sessions (default 10).' } } },
		run: (args, events, _now, tz) =>
			projectSessions(events)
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
				}))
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
		description: 'Where the week stands: sessions done against what the plan asks over the trailing seven days, what is behind, and what Today would offer next, best first.',
		inputSchema: { type: 'object', properties: {} },
		run: (_args, events, now, tz) => {
			const plan = currentPlan(events);
			const tally = weekTally(events, plan, now, tz);
			return {
				programme: plan.name,
				done: tally.done,
				asked: tally.asked,
				behind: tally.gaps,
				next: queue(events, plan, now, tz)
					.slice(0, 5)
					.map((c) => ({ routine: c.title, discipline: c.discipline, minutes: c.minutes, due: c.due, why: c.why }))
			};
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
				instructions: `Read-only access to one person’s training ledger: their sessions, sets and the week’s plan. Loads are in pounds; "lb each hand" is per dumbbell. A "date" is the day in ${ctx.tz}; an "at" is UTC.`
			});
		}
		case 'ping':
			return ok(msg.id, {});
		case 'tools/list':
			return ok(msg.id, { tools: TOOLS.map(({ run: _, ...t }) => t) });
		case 'tools/call': {
			const tool = TOOLS.find((t) => t.name === params.name);
			if (!tool) return fail(msg.id, -32602, `Unknown tool: ${String(params.name)}`);
			const args = (params.arguments ?? {}) as Record<string, unknown>;
			const result = tool.run(args, await ctx.events(), ctx.now, ctx.tz);
			return ok(msg.id, { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: Array.isArray(result) ? { items: result } : result });
		}
		default:
			return fail(msg.id, -32601, `Method not found: ${msg.method}`);
	}
}
