import { describe, expect, it } from 'vitest';
import type { LedgerEvent } from '$lib/domain/events';
import { handleRpc, type RpcContext } from './mcp';
import { READ_TOOLS as TOOLS } from './mcp-read';

const NOW = Date.parse('2026-08-23T18:00:00Z');
const at = new Date(NOW - 86_400_000).toISOString();
/** One finished lift: two sets of a made-up exercise, so the tools have something to fold. */
const EVENTS = [
	{ type: 'SessionStarted', data: { session: 's1', plan: 'ab-fullbody-v1', routine: 'A', at, mode: 'live', discipline: 'lift' } },
	{ type: 'EntryLogged', data: { session: 's1', item: 'Back Squat', index: 1, at, measure: { of: 'load', load: 60, reps: 8 } } },
	{ type: 'EntryLogged', data: { session: 's1', item: 'Back Squat', index: 2, at, measure: { of: 'load', load: 60, reps: 7 } } },
	{ type: 'SessionFinished', data: { session: 's1', at } }
] as LedgerEvent[];
const ctx: RpcContext = { events: async () => EVENTS, execute: async () => 'not here', write: false, now: NOW, tz: 'America/New_York' };
const call = (name: string, args: Record<string, unknown> = {}) => handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, ctx);
const callOn = (events: LedgerEvent[], name: string, args: Record<string, unknown> = {}) =>
	handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { ...ctx, events: async () => events });
const payload = (r: Awaited<ReturnType<typeof call>>) => JSON.parse((r as { result: { content: { text: string }[] } }).result.content[0].text);

describe('the MCP handshake', () => {
	it('answers initialize in the version asked, or its newest', async () => {
		const asked = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }, ctx);
		expect(asked).toMatchObject({ result: { protocolVersion: '2025-03-26', capabilities: { tools: {} } } });
		const other = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } }, ctx);
		expect(other).toMatchObject({ result: { protocolVersion: '2025-06-18' } });
	});
	it('gives a notification no answer, and an unknown method an error', async () => {
		expect(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx)).toBeNull();
		expect(await handleRpc({ jsonrpc: '2.0', id: 3, method: 'resources/list' }, ctx)).toMatchObject({ error: { code: -32601 } });
	});
	it('lists only what this connection may do, and says so', async () => {
		const names = async (write: boolean) => ((await handleRpc({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, { ...ctx, write })) as { result: { tools: { name: string; annotations: object }[] } }).result.tools;
		expect((await names(false)).every((t) => 'readOnlyHint' in t.annotations && t.annotations.readOnlyHint)).toBe(true);
		expect((await names(true)).filter((t) => 'destructiveHint' in t.annotations && t.annotations.destructiveHint).map((t) => t.name)).toEqual(['remove_workout']);
		expect(await call('log_sets', { exercise: 'Goblet Squat', sets: [{ set: 1, weight: 35, reps: 8 }] })).toMatchObject({ result: { isError: true, content: [{ text: expect.stringContaining('can only read') }] } });
	});
	it('lists every tool without its code', async () => {
		const r = (await handleRpc({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, ctx)) as { result: { tools: object[] } };
		expect(r.result.tools.map((t) => (t as { name: string }).name)).toEqual(TOOLS.map((t) => t.name));
		expect(r.result.tools.every((t) => !('run' in t))).toBe(true);
	});
});

describe('the tools', () => {
	it('recent_sessions folds the stream the Ledger folds', async () => {
		const [s] = payload(await call('recent_sessions'));
		expect(s).toMatchObject({ discipline: 'lift', finished: true, exercises: [{ name: 'Back Squat', logged: '60 lb · 8 · 7', unit: 'lb', sets: [{ load: 60, reps: 8 }, { load: 60, reps: 7 }] }] });
	});
	it('exercise_history finds a name whatever its case, and lists the names when it cannot', async () => {
		expect(payload(await call('exercise_history', { exercise: 'back squat' }))).toMatchObject({ exercise: 'Back Squat', sessions: [{ sets: [{ reps: 8 }, { reps: 7 }] }] });
		expect(payload(await call('exercise_history', { exercise: 'Deadlift' }))).toEqual({ exercises: ['Back Squat'], note: 'No history for "Deadlift".' });
	});
	it('says what a load counts, and gives a hold no unit', async () => {
		const start = EVENTS[0];
		const events = [start,
			{ type: 'EntryLogged', data: { session: 's1', item: 'Romanian Deadlift', index: 1, at, measure: { of: 'load', load: 40, reps: 12 } } },
			{ type: 'EntryLogged', data: { session: 's1', item: 'Long-Lever Plank', index: 1, at, measure: { of: 'hold', seconds: 20, target: 20 } } }
		] as LedgerEvent[];
		const r = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'recent_sessions' } }, { ...ctx, events: async () => events });
		const [rdl, plank] = payload(r)[0].exercises;
		expect(rdl).toMatchObject({ logged: '40 lb each hand · 12', unit: 'lb each hand' });
		expect(plank).toEqual({ name: 'Long-Lever Plank', logged: '20s', sets: [{ of: 'hold', seconds: 20, target: 20 }] });
	});
	it('dates a session by the day it was at home, not in UTC', async () => {
		const late = EVENTS.map((e) => ({ ...e, data: { ...e.data, at: '2026-08-22T01:00:00.000Z' } })) as LedgerEvent[];
		const ask = async (name: string, tz: string) =>
			payload(await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { exercise: 'Back Squat' } } }, { ...ctx, events: async () => late, tz }));
		expect((await ask('recent_sessions', 'America/New_York'))[0].date).toBe('Fri, Aug 21');
		expect((await ask('exercise_history', 'America/New_York')).sessions[0].date).toBe('Fri, Aug 21');
		expect((await ask('recent_sessions', 'UTC'))[0].date).toBe('Sat, Aug 22');
	});
	it('this_week counts the week against the plan', async () => {
		const w = payload(await call('this_week'));
		expect(w.done).toBe(1);
		expect(w.next.length).toBeGreaterThan(0);
	});
	it('plan_settings says how the training is set up, and when that changed', async () => {
		const set = [...EVENTS,
			{ type: 'BlockToggled', data: { block: 'yoga', on: false, at } },
			{ type: 'GoalSet', data: { practice: 'lift', sessions: 3, floor: 1, at } },
			{ type: 'RestSet', data: { seconds: 120, at } }
		] as LedgerEvent[];
		const p = payload(await callOn(set, 'plan_settings'));
		expect(p.programme.name).toBe('Full Body, Twice a Week');
		expect(p.other_programmes.map((x: { name: string }) => x.name)).toEqual(['Full Range of Motion']);
		expect(p.rest_seconds).toBe(120);
		expect(p.practices).toEqual([
			{ practice: 'strength', on: true, goal: '3 a week · 1 at home', done: 1, asked: 3 },
			{ practice: 'yoga', on: false, goal: null },
			{ practice: 'stretch', on: true, goal: null, done: 0, asked: 2 },
			{ practice: 'cardio', on: true, goal: null, done: 0, asked: 2 }
		]);
		expect(p.changes).toEqual([{ date: 'Sat, Aug 22', at, change: 'yoga off · strength 3 a week · 1 at home' }]);
		expect(p.routines.map((r: { routine: string }) => r.routine)).not.toContain('Invicta');
	});
	it('workout_details writes a workout out with the sets the rule gives next', async () => {
		const earned = [EVENTS[0], ...[1, 2, 3].map((index) => ({ type: 'EntryLogged', data: { session: 's1', item: 'Goblet Squat', index, at, measure: { of: 'load', load: 35, reps: 12 } } })), EVENTS[3]] as LedgerEvent[];
		const a = payload(await callOn(earned, 'workout_details', { routine: 'gym a: squat & row' }));
		expect(a).toMatchObject({ routine: 'Gym A: Squat & Row', discipline: 'lift' });
		expect(a.warm_up.length).toBeGreaterThan(0);
		expect(a.exercises[0]).toMatchObject({ name: 'Goblet Squat', dose: '3 × 6–12', next: '40 lb · 6 · 6 · 6', unit: 'lb', change: 'Every set goes up to 40 lb.' });
		const mixed = earned.map((e) => (e.type === 'EntryLogged' && e.data.index === 3 ? { ...e, data: { ...e.data, measure: { of: 'load', load: 35, reps: 8 } } } : e)) as LedgerEvent[];
		expect(payload(await callOn(mixed, 'workout_details', { routine: 'Gym A: Squat & Row' })).exercises[0]).toMatchObject({ next: '40×6 · 40×6 · 35×9', unit: 'lb' });
		const week = payload(await callOn(earned, 'this_week'));
		expect(payload(await callOn(earned, 'workout_details')).routine).toBe(week.next[0].routine);
		expect(payload(await callOn(earned, 'workout_details', { routine: 'Yoga class' }))).toMatchObject({ class: true, minutes: 60 });
		expect(payload(await callOn(earned, 'workout_details', { routine: 'Zumba' }))).toMatchObject({ note: 'No routine called "Zumba".' });
	});
	it('writes out every routine on the menu', async () => {
		for (const { routine } of payload(await call('plan_settings')).routines) expect(payload(await call('workout_details', { routine })).routine).toBe(routine);
	});
	it('reaches any day of the history, by the day at home, and says so when a date is not one', async () => {
		const late = EVENTS.map((e) => ({ ...e, data: { ...e.data, at: '2026-08-01T01:00:00.000Z' } })) as LedgerEvent[]; // July 31 in New York
		expect(payload(await callOn(late, 'recent_sessions', { from: '2026-07-31', to: '2026-07-31' }))).toHaveLength(1);
		expect(payload(await callOn(late, 'recent_sessions', { from: '2026-08-01' }))).toEqual([]);
		expect(payload(await callOn(late, 'monthly_totals'))).toEqual({ sessions: 1, months: [{ month: '2026-07', sessions: 1, by_discipline: { lift: 1 } }] });
		expect(await call('recent_sessions', { from: 'last week' })).toMatchObject({ result: { isError: true, content: [{ text: '"from" must be a date like 2026-12-31.' }] } });
	});
	it('this_week shows a session in progress, and an empty ledger answers everything', async () => {
		expect(payload(await callOn(EVENTS.slice(0, 2), 'this_week')).in_progress).toMatchObject({ routine: 'Gym A: Squat & Row', so_far: '1 set' });
		expect(payload(await call('this_week')).in_progress).toBeNull();
		for (const t of TOOLS) expect(await callOn([], t.name)).toHaveProperty('result.content');
	});
	it('refuses a tool it does not have', async () => {
		expect(await call('log_everything')).toMatchObject({ error: { code: -32602 } });
	});
});
