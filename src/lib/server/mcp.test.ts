import { describe, expect, it } from 'vitest';
import type { LedgerEvent } from '$lib/domain/events';
import { handleRpc, TOOLS } from './mcp';

const NOW = Date.parse('2026-08-23T18:00:00Z');
const at = new Date(NOW - 86_400_000).toISOString();
/** One finished lift: two sets of a made-up exercise, so the tools have something to fold. */
const EVENTS = [
	{ type: 'SessionStarted', data: { session: 's1', plan: 'ab-fullbody-v1', routine: 'A', at, mode: 'live', discipline: 'lift' } },
	{ type: 'EntryLogged', data: { session: 's1', item: 'Back Squat', index: 1, at, measure: { of: 'load', load: 60, reps: 8 } } },
	{ type: 'EntryLogged', data: { session: 's1', item: 'Back Squat', index: 2, at, measure: { of: 'load', load: 60, reps: 7 } } },
	{ type: 'SessionFinished', data: { session: 's1', at } }
] as LedgerEvent[];
const ctx = { events: async () => EVENTS, now: NOW, tz: 'America/New_York' };
const call = (name: string, args: Record<string, unknown> = {}) => handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, ctx);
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
			payload(await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { exercise: 'Back Squat' } } }, { events: async () => late, now: NOW, tz }));
		expect((await ask('recent_sessions', 'America/New_York'))[0].date).toBe('Fri, Aug 21');
		expect((await ask('exercise_history', 'America/New_York')).sessions[0].date).toBe('Fri, Aug 21');
		expect((await ask('recent_sessions', 'UTC'))[0].date).toBe('Sat, Aug 22');
	});
	it('this_week counts the week against the plan', async () => {
		const w = payload(await call('this_week'));
		expect(w.done).toBe(1);
		expect(w.next.length).toBeGreaterThan(0);
	});
	it('refuses a tool it does not have', async () => {
		expect(await call('log_set')).toMatchObject({ error: { code: -32602 } });
	});
});
