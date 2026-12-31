import { EmmettError } from '@event-driven-io/emmett';
import { describe, expect, it } from 'vitest';
import type { LedgerCommand } from '$lib/domain/commands';
import { currentState, decide, evolve } from '$lib/domain/decider';
import type { LedgerEvent } from '$lib/domain/events';
import { goals } from '$lib/domain/projections';
import { handleRpc } from './mcp';

const NOW = Date.parse('2026-08-23T18:00:00Z'); // Sunday, 2 pm in New York
const TZ = 'America/New_York';

/** A ledger in memory behind the real decider: each command decides on the state the one before left, and one refusal lands nothing — as tryCommand has it. */
function ledger() {
	const stream: LedgerEvent[] = [];
	const execute = async (commands: LedgerCommand[]) => {
		try {
			const fresh: LedgerEvent[] = [];
			let state = currentState(stream);
			for (const c of commands) for (const e of decide(c, state)) (fresh.push(e), (state = evolve(state, e)));
			stream.push(...fresh);
			return null;
		} catch (e) {
			if (e instanceof EmmettError) return e.message;
			throw e;
		}
	};
	const send = async (name: string, args: Record<string, unknown> = {}) =>
		(await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { events: async () => [...stream], execute, write: true, now: NOW, tz: TZ })) as { result: { isError?: true; content: { text: string }[] } };
	return {
		stream,
		/** the answer of a call that must work */
		ask: async (name: string, args?: Record<string, unknown>) => {
			const { result } = await send(name, args);
			if (result.isError) throw new Error(result.content[0].text);
			return JSON.parse(result.content[0].text);
		},
		/** the sentence of a call that must not, and that nothing landed */
		no: async (name: string, args?: Record<string, unknown>) => {
			const before = stream.length;
			const { result } = await send(name, args);
			expect(result.isError).toBe(true);
			expect(stream).toHaveLength(before);
			return result.content[0].text;
		}
	};
}
const GYM_A = 'Gym A: Squat & Row';
const squat = (set: number, weight: number, reps: number) => ({ exercise: 'goblet squat', sets: [{ set, weight, reps }] });

describe('a live workout, by voice', () => {
	it('starts, logs, finishes, and counts', async () => {
		const l = ledger();
		expect((await l.ask('start_workout', { routine: 'gym a: squat & row' })).started).toMatchObject({ routine: GYM_A, discipline: 'lift', finished: false, mode: 'live' });
		const r = await l.ask('log_sets', { exercise: 'Goblet Squat', sets: [{ set: 1, weight: 35, reps: 12 }, { set: 2, weight: 35, reps: 10 }] });
		expect(r).toMatchObject({ logged: 2, workout: { exercises: [{ name: 'Goblet Squat', logged: '35 lb · 12 · 10' }] } });
		await l.ask('log_sets', { exercise: 'Long-Lever Plank', sets: [{ set: 1, seconds: 8 }] });
		expect((await l.ask('finish_workout')).finished).toMatchObject({ finished: true, summary: '3 sets' });
		expect(await l.ask('this_week')).toMatchObject({ done: 1, in_progress: null });
		// a hold keeps the seconds it was meant to reach, so one cut short is not read as earned
		expect(l.stream.find((e) => e.type === 'EntryLogged' && e.data.item === 'Long-Lever Plank')).toMatchObject({ data: { measure: { of: 'hold', seconds: 8, target: 10 } } });
	});
	it('logs a set once however often it is sent, and never over another', async () => {
		const l = ledger();
		await l.ask('start_workout', { routine: GYM_A });
		await l.ask('log_sets', squat(1, 35, 12));
		expect((await l.ask('log_sets', squat(1, 35, 12))).logged).toBe(0);
		expect(await l.no('log_sets', squat(1, 40, 12))).toBe('Set 1 of Goblet Squat is already logged as 35 lb · 12. Use correct_sets to change it.');
	});
	it('refuses what it would have to guess', async () => {
		const l = ledger();
		expect(await l.no('log_sets', squat(1, 35, 12))).toContain('No workout in progress');
		await l.ask('start_workout', { routine: GYM_A });
		expect(await l.no('start_workout', { routine: GYM_A })).toContain('already in progress');
		expect(await l.no('log_sets', { exercise: 'Goblet Squat', sets: [{ set: 1, reps: 12 }] })).toBe('Goblet Squat is counted in weight and reps.');
		expect(await l.no('log_sets', { exercise: 'Long-Lever Plank', sets: [{ set: 1, seconds: 20, weight: 10 }] })).toBe('Long-Lever Plank is counted in seconds.');
		expect(await l.no('log_sets', { exercise: 'Goblet Squat', sets: [{ weight: 35, reps: 12 }] })).toContain('needs its number');
		expect(await l.no('log_sets', { exercise: 'Goblet Squat', sets: [{ set: 1, weight: 35, reps: 12 }, { set: 1, weight: 35, reps: 9 }] })).toContain('twice');
		expect(await l.no('log_sets', { exercise: 'Zercher Squat', sets: [{ set: 1, weight: 35, reps: 12 }] })).toContain('no exercise called "Zercher Squat"');
		expect(await l.no('log_sets', squat(1, 35, 400))).toBe('Reps are out of range.');
		expect(await l.no('start_workout', { routine: 'Yoga class' })).toContain('log_past_workout');
	});
	it('corrects the latest workout, changing only what was said', async () => {
		const l = ledger();
		await l.ask('start_workout', { routine: GYM_A });
		await l.ask('log_sets', squat(1, 35, 12));
		await l.ask('finish_workout');
		expect((await l.ask('correct_sets', { exercise: 'Goblet Squat', sets: [{ set: 1, weight: 40 }] })).corrected.exercises[0].logged).toBe('40 lb · 12');
		expect(await l.no('correct_sets', { exercise: 'Goblet Squat', sets: [{ set: 2, reps: 9 }] })).toBe('Set 2 of Goblet Squat was never logged.');
		expect(await l.no('correct_sets', { exercise: 'Goblet Squat', sets: [{ set: 1 }] })).toBe('Goblet Squat is counted in weight and reps.');
		expect(await l.no('correct_sets', { exercise: 'Goblet Squat', sets: [{ set: 1, seconds: 9 }] })).toBe('Goblet Squat is counted in weight and reps.');
	});
});

describe('a workout already over', () => {
	const run = { routine: 'Easy run', day: '2026-08-22', time: '07:30', minutes: 32 };
	it('lands on the person’s clock, once, and again after it is removed', async () => {
		const l = ledger();
		const { logged } = await l.ask('log_past_workout', run);
		expect(logged).toMatchObject({ at: '2026-08-22T11:30:00.000Z', date: 'Sat, Aug 22', minutes: 32, finished: true, mode: 'after' });
		expect(await l.no('log_past_workout', run)).toBe('That session is already in the ledger.');
		expect((await l.ask('remove_workout', { session: logged.session })).removed.session).toBe(logged.session);
		expect(await l.ask('recent_sessions')).toEqual([]);
		expect(await l.ask('remove_workout', { session: logged.session })).toEqual({ note: 'That workout was already removed.' });
		expect((await l.ask('log_past_workout', run)).logged.minutes).toBe(32);
	});
	it('takes how far a run went when it was said', async () => {
		const l = ledger();
		expect((await l.ask('log_past_workout', { ...run, miles: 3.1 })).logged).toMatchObject({ minutes: 32, miles: 3.1, summary: '32 min · 3.1 mi' });
		// a fix to one number keeps the other
		expect((await l.ask('correct_sets', { exercise: 'Easy run', sets: [{ set: 1, minutes: 30 }] })).corrected).toMatchObject({ minutes: 30, miles: 3.1 });
		expect((await l.ask('correct_sets', { exercise: 'Easy run', sets: [{ set: 1, miles: 3.4 }] })).corrected).toMatchObject({ minutes: 30, miles: 3.4 });
		expect((await l.ask('log_past_workout', { ...run, time: '09:30' })).logged).not.toHaveProperty('miles');
		expect(await l.no('log_past_workout', { ...run, time: '10:30', miles: '3' })).toContain('must be a number');
		expect(await l.no('log_past_workout', { ...run, routine: 'Yoga class', miles: 3 })).toBe('Only a run has a distance.');
		expect(await l.no('log_past_workout', { ...run, routine: GYM_A, as_planned: true, miles: 3 })).toBe('Only a run has a distance.');
	});
	it('logs a live run once, however its distance is rounded', async () => {
		const l = ledger();
		await l.ask('start_workout', { routine: 'Easy run' });
		const sent = { exercise: 'Easy run', sets: [{ set: 1, minutes: 31.6, miles: 3.114 }] };
		expect((await l.ask('log_sets', sent)).workout).toMatchObject({ minutes: 32, miles: 3.11 });
		expect((await l.ask('log_sets', sent)).logged).toBe(0);
		expect(await l.no('log_sets', { exercise: 'Easy run', sets: [{ set: 1, minutes: 32, miles: 4 }] })).toBe('Set 1 of Easy run is already logged as 32 min · 3.11 mi. Use correct_sets to change it.');
		expect(await l.no('log_sets', { exercise: 'Easy run', sets: [{ set: 2, miles: 3 }] })).toBe('Easy run is counted in minutes, and miles if known.');
	});
	it('takes a class by its minutes, a lift by its sets or as the plan had it', async () => {
		const l = ledger();
		expect((await l.ask('log_past_workout', { ...run, routine: 'Yoga class', minutes: 75 })).logged).toMatchObject({ discipline: 'yoga', minutes: 75 });
		const lift = { ...run, routine: GYM_A, time: '18:00' };
		expect(await l.no('log_past_workout', lift)).toContain('What was done?');
		const { logged } = await l.ask('log_past_workout', { ...lift, exercises: [{ exercise: 'Goblet Squat', sets: [{ set: 1, weight: 35, reps: 12 }] }] });
		expect(logged.exercises).toMatchObject([{ name: 'Goblet Squat', logged: '35 lb · 12' }]);
		const planned = await l.ask('log_past_workout', { ...lift, day: '2026-08-20', as_planned: true });
		expect(planned.logged.exercises).toHaveLength(5);
	});
	it('refuses the future, the far past, and a time it cannot read', async () => {
		const l = ledger();
		expect(await l.no('log_past_workout', { ...run, day: '2026-08-23', time: '13:45' })).toContain('has to be over'); // ends 2:17 pm, and it is 2 pm
		expect(await l.no('log_past_workout', { ...run, day: '2026-08-01' })).toContain('last 14 days');
		expect(await l.no('log_past_workout', { ...run, time: 'morning' })).toContain('When did it begin?');
		expect(await l.no('log_past_workout', { ...run, day: '2026-08-32' })).toContain('must be a date');
		expect(await l.no('log_past_workout', { ...run, minutes: '32' })).toContain('How long');
		expect(await l.no('remove_workout', { session: 'nope' })).toBe('No such session in this ledger.');
	});
});

describe('the settings', () => {
	it('change together, and say how it stands after', async () => {
		const l = ledger();
		const { settings } = await l.ask('change_settings', { programme: 'full range of motion', rest_seconds: 120, practices: [{ practice: 'yoga', on: false }, { practice: 'strength', sessions_a_week: 4, at_home: 1 }] });
		expect(settings).toMatchObject({ programme: 'Full Range of Motion', rest_seconds: 120 });
		expect(settings.practices[0]).toMatchObject({ practice: 'strength', goal: '4 a week · 1 at home', asked: 4 });
		expect(settings.practices[1]).toEqual({ practice: 'yoga', on: false, goal: null });
	});
	it('carry over the part of a goal nobody mentioned', async () => {
		const l = ledger();
		await l.ask('change_settings', { practices: [{ practice: 'cardio', minutes_a_run: 40 }, { practice: 'strength', sessions_a_week: 3, at_home: 2 }] });
		expect(goals(l.stream)).toEqual({ run: { sessions: 2, minutes: 40 }, lift: { sessions: 3, floor: 2 } });
		await l.ask('change_settings', { practices: [{ practice: 'cardio', sessions_a_week: 3 }, { practice: 'strength', sessions_a_week: 1 }] });
		expect(goals(l.stream)).toEqual({ run: { sessions: 3, minutes: 40 }, lift: { sessions: 1, floor: 1 } });
	});
	it('land all or none, and refuse what the Plan would', async () => {
		const l = ledger();
		expect(await l.no('change_settings', { practices: [{ practice: 'yoga', on: false }], rest_seconds: 100 })).toContain('15s steps');
		expect(await l.no('change_settings', { rest_seconds: '90' })).toContain('15s steps');
		expect(await l.no('change_settings', { programme: 'Starting Strength' })).toContain('The programmes are');
		expect(await l.no('change_settings', { practices: [{ practice: 'yoga', minutes_a_run: 30 }] })).toBe('Only the run has minutes.');
		expect(await l.no('change_settings', { practices: [{ practice: 'cardio', on: 'no' }] })).toContain('true or false');
		expect(await l.no('change_settings', {})).toBe('Nothing to change.');
	});
});
