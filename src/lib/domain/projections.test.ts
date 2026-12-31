import { describe, expect, it } from 'vitest';
import type { LedgerEvent, StoredEvent } from './events';
import { countOf } from './measure';
import type { Discipline, Exercise, Plan } from './plan';
import { DEFAULT_PROGRAMMES } from './plans';
import { suggest } from './progression';
import { activeProgramme, currentPlan, goals, historyFor, monthGrid, planFor, practicesOn, projectSessions, restSeconds, sessionEntries, weekChanges, weekStrip } from './projections';
import { RECENT_DAYS, dealByGroup, nextInCycle, poolOf, queue, roundsFor, staleness, tuckedAway, turnOf, weekProgress, weekTally } from './week';
import { upcastAll } from './upcast';

const DAY = 86400000;
const NOW = Date.parse('2026-08-23T18:00:00Z');
const TZ = 'America/New_York';

type Entry = {
	daysAgo: number;
	sets: [weight: number, reps: number, target?: number][];
	unit?: 's';
	removed?: boolean;
	session?: string;
	day?: string;
};

/** Written in the retired SetLogged shape on purpose, so every fold below also proves the read boundary. */
function ledger(name: string, entries: Entry[], now = NOW): LedgerEvent[] {
	const out: StoredEvent[] = [];
	entries.forEach((e, i) => {
		const session = e.session ?? `s${i}`;
		const at = new Date(now - e.daysAgo * DAY).toISOString();
		out.push({ type: 'SessionStarted', data: { session, plan: 'p', day: e.day ?? 'A', at } });
		e.sets.forEach(([weight, reps, target], j) =>
			out.push({
				type: 'SetLogged',
				data: { session, plan: 'p', day: 'A', exercise: name, weight, reps, set: j + 1, at, ...(e.unit ? { unit: e.unit } : {}), ...(target !== undefined ? { target } : {}) }
			})
		);
		out.push({ type: 'SessionFinished', data: { session, plan: 'p', day: 'A', at } });
		if (e.removed) out.push({ type: 'SessionRemoved', data: { session, at } });
	});
	return upcastAll(out);
}
const raw = (type: string, data: unknown): LedgerEvent[] => upcastAll([{ type, data }]);
const did = (session: string, routine: string, discipline: Discipline, daysAgo: number, plan = 'p'): LedgerEvent[] => {
	const at = new Date(NOW - daysAgo * DAY).toISOString();
	return [
		{ type: 'SessionStarted', data: { session, plan, discipline, routine, at, mode: 'live' } },
		{ type: 'SessionFinished', data: { session, at } }
	];
};

const goblet: Exercise = { name: 'Goblet Squat', equip: '', tag: '', kind: 'load', sets: 3, lo: 6, hi: 12, progress: { of: 'size', start: 35, inc: 5, rack: 'dumbbell' } };
const press: Exercise = { name: 'Chest Press', equip: '', tag: '', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 45, inc: 5 } };
const plank: Exercise = { name: 'Long-Lever Plank', equip: '', tag: '', kind: 'hold', sets: 3, lo: 10, hi: 20, progress: { of: 'time', inc: 5 } };
const stretch: Exercise = { name: 'Calf stretch', equip: 'Mat', tag: '', kind: 'hold', sets: 2, lo: 45, hi: 45, progress: { of: 'none' }, side: 'sets' };
const runEx: Exercise = { name: 'Easy run', equip: 'Shoes', tag: '', kind: 'run', sets: 1, lo: 30, hi: 30, progress: { of: 'none' } };
const pushup: Exercise = { name: 'Push-up', equip: '', tag: '', kind: 'reps', sets: 2, lo: 8, hi: 15, progress: { of: 'variant', ladder: ['Incline push-up', 'Push-up'] } };

const plan: Plan = {
	id: 'p', name: 'P', schedule: '',
	cycles: [
		{ id: 'lift', title: 'Lift', routines: ['A', 'B'], target: 3 },
		{ id: 'mob', title: 'Stretch', routines: ['S'], target: 3 },
		{ id: 'run', title: 'Run', routines: ['run'], target: 3 },
		{ id: 'floor', title: 'Floor', routines: ['bw1'], target: 0, standsInFor: 'lift' }
	],
	routineInfo: {
		A: { title: 'Squat & Shove', discipline: 'lift' },
		B: { title: 'Hinge & Haul', discipline: 'lift' },
		S: { title: 'Morning stretch', discipline: 'mobility' },
		run: { title: 'Easy run', discipline: 'run' },
		bw1: { title: 'Push & Squat', discipline: 'bodyweight' }
	},
	routines: { A: [goblet], B: [press], S: [stretch], run: [runEx], bw1: [pushup] }
};
const [LIFT, MOB, RUN, FLOOR] = plan.cycles;

describe('historyFor — the seam between the read model and the rule', () => {
	it('lists an exercise newest first, as measures, and leaves out the session in progress', () => {
		const ev = ledger('Goblet Squat', [
			{ daysAgo: 0, sets: [[35, 12], [35, 12], [35, 12]], session: 'live' },
			{ daysAgo: 4, sets: [[35, 8], [35, 8], [35, 8]] },
			{ daysAgo: 9, sets: [[30, 12]] }
		]);
		const h = historyFor(ev, 'Goblet Squat', 'live');
		expect(h.map((x) => x.sets.length)).toEqual([3, 1]);
		expect(h[0].sets[0]).toEqual({ of: 'load', load: 35, reps: 8 });
		expect(historyFor(ev, 'Goblet Squat')).toHaveLength(3);
		expect(historyFor(ev, 'Chest Press')).toEqual([]);
		expect(suggest(h, goblet, NOW)).toMatchObject({ reason: 'hold' });
		expect(suggest(historyFor(ev, 'Goblet Squat'), goblet, NOW)).toMatchObject({ reason: 'increase' });
	});
	it('ignores a removed session for both history and the clock', () => {
		const ev = ledger('Goblet Squat', [
			{ daysAgo: 2, sets: [[50, 12], [50, 12], [50, 12]], removed: true },
			{ daysAgo: 20, sets: [[45, 10], [45, 10], [45, 10]] }
		]);
		const s = suggest(historyFor(ev, 'Goblet Squat'), goblet, NOW);
		expect(s).toMatchObject({ reason: 'reentry', weight: 40 });
		expect(Math.floor(s.daysSince!)).toBe(20);
	});
});

describe('projectSessions — one fold per stream', () => {
	it('hands the same sessions back for the same array, and folds a new array afresh', () => {
		const ev = ledger('Goblet Squat', [{ daysAgo: 1, sets: [[35, 10]] }]);
		const once = projectSessions(ev);
		expect(projectSessions(ev)).toBe(once);
		const again = projectSessions([...ev, ...did('s9', 'S', 'mobility', 0)]);
		expect(again).not.toBe(once);
		expect(again.map((s) => s.id)).toEqual(['s9', 's0']);
		expect(once.map((s) => s.id)).toEqual(['s0']);
	});
});

describe('corrections — the last word on an entry', () => {
	const at = new Date(NOW - DAY).toISOString();
	const base: LedgerEvent[] = [
		{ type: 'SessionStarted', data: { session: 'x', plan: 'p', discipline: 'lift', routine: 'A', at, mode: 'live' } },
		{ type: 'EntryLogged', data: { session: 'x', item: 'Goblet Squat', index: 1, at, measure: { of: 'load', load: 35, reps: 10 } } },
		{ type: 'EntryLogged', data: { session: 'x', item: 'Goblet Squat', index: 2, at, measure: { of: 'load', load: 35, reps: 9 } } },
		{ type: 'EntryLogged', data: { session: 'x', item: 'Easy run', index: 1, at, measure: { of: 'duration', minutes: 30 } } }
	];
	const fixed: LedgerEvent[] = [
		...base,
		{ type: 'EntryCorrected', data: { session: 'x', item: 'Goblet Squat', index: 1, at: new Date(NOW).toISOString(), measure: { of: 'load', load: 40, reps: 8 } } },
		{ type: 'EntryCorrected', data: { session: 'x', item: 'Easy run', index: 1, at: new Date(NOW).toISOString(), measure: { of: 'duration', minutes: 32 } } },
		{ type: 'EntryCorrected', data: { session: 'x', item: 'Goblet Squat', index: 3, at, measure: { of: 'load', load: 1, reps: 1 } } } // never logged: ignored
	];
	it('replaces the set in place, so the rule and the ledger read the corrected number', () => {
		const [s] = projectSessions(fixed);
		expect(s.rows).toEqual([{ item: 'Goblet Squat', sets: [{ of: 'load', load: 40, reps: 8 }, { of: 'load', load: 35, reps: 9 }], indices: [1, 2] }]);
		expect(s.minutes).toBe(32);
		expect(s.durations).toEqual([{ item: 'Easy run', index: 1, minutes: 32 }]);
		expect(s.entries).toBe(3);
		expect(s.discipline).toBe('lift');
		expect(historyFor(fixed, 'Goblet Squat')[0].sets[0]).toEqual({ of: 'load', load: 40, reps: 8 });
	});
	it('keeps sets in set order whatever order they arrived, and says which set each was', () => {
		const swapped = [base[0], base[2], base[1]];
		expect(projectSessions(swapped)[0].rows[0].sets.map((m) => countOf(m))).toEqual([10, 9]);
		const skipped = [base[0], base[2]];
		expect(projectSessions(skipped)[0].rows[0]).toEqual({ item: 'Goblet Squat', sets: [{ of: 'load', load: 35, reps: 9 }], indices: [2] });
	});
	it('hands the floor its entries with the correction applied and the original clock kept', () => {
		const entries = sessionEntries(fixed, 'x');
		expect(entries.map((e) => e.measure)).toEqual([
			{ of: 'load', load: 40, reps: 8 },
			{ of: 'load', load: 35, reps: 9 },
			{ of: 'duration', minutes: 32 }
		]);
		expect(entries[0].at).toBe(at);
		expect(sessionEntries(fixed, 'other')).toEqual([]);
	});
});

describe('cycles — where each one is turned to, and how far behind', () => {
	it('turns to the routine after the last one finished; a removed one, another plan’s, or an unfinished one does not count', () => {
		expect(nextInCycle([], plan, LIFT)).toBe('A');
		expect(nextInCycle(ledger('Goblet Squat', [{ daysAgo: 2, sets: [[35, 10]] }]), plan, LIFT)).toBe('B');
		expect(nextInCycle(ledger('Chest Press', [{ daysAgo: 2, sets: [[45, 10]], day: 'B' }]), plan, LIFT)).toBe('A');
		expect(nextInCycle(ledger('Chest Press', [{ daysAgo: 4, sets: [[45, 10]], day: 'B' }, { daysAgo: 2, sets: [[45, 10]], day: 'B' }]), plan, LIFT)).toBe('A');
		expect(nextInCycle(ledger('Goblet Squat', [{ daysAgo: 2, sets: [[35, 10]], removed: true }]), plan, LIFT)).toBe('A');
		expect(nextInCycle(did('o', 'A', 'lift', 2, 'other'), plan, LIFT)).toBe('A');
		expect(nextInCycle([...did('h', 'S', 'mobility', 2)], plan, FLOOR)).toBe('bw1');
		const open: LedgerEvent = { type: 'SessionStarted', data: { session: 'o', plan: 'p', discipline: 'lift', routine: 'A', at: new Date(NOW).toISOString(), mode: 'live' } };
		expect(nextInCycle([open], plan, LIFT)).toBe('A');
	});
	it('counts this cycle’s sessions in the trailing week, by what the session says it was', () => {
		const ev = [
			...ledger('Goblet Squat', [{ daysAgo: 1, sets: [[35, 10]] }, { daysAgo: 6, sets: [[35, 10]] }, { daysAgo: 8, sets: [[35, 10]] }]),
			...did('st', 'S', 'mobility', 3),
			...did('y', 'hips', 'yoga', 2, 'other'),
			...raw('RunLogged', { minutes: 30, at: new Date(NOW - 2 * DAY).toISOString() })
		];
		expect(weekProgress(ev, plan, LIFT, NOW, TZ)).toEqual({ done: 2, target: 3 });
		expect(weekProgress(ev, plan, MOB, NOW, TZ)).toEqual({ done: 2, target: 3 }); // the stretch, and the yoga on a day without one
		expect(weekProgress(ev, plan, RUN, NOW, TZ)).toEqual({ done: 1, target: 3 });
		expect(weekProgress(ev, plan, FLOOR, NOW, TZ)).toEqual({ done: 2, target: 3 });
		expect(staleness(ev, plan, NOW, TZ).map((s) => [s.cycle, s.daysSince === null ? null : Math.round(s.daysSince)])).toEqual([
			['lift', 1], ['mob', 2], ['run', 2], ['floor', 1]
		]);
		expect(staleness([], plan, NOW, TZ).every((s) => s.daysSince === null)).toBe(true);
	});
	it('counts a floor session and a lift as one week — the two pool, and each keeps its own pointer', () => {
		const ev = [...ledger('Goblet Squat', [{ daysAgo: 6, sets: [[35, 10]] }]), ...did('f', 'bw1', 'bodyweight', 1)];
		expect(weekProgress(ev, plan, LIFT, NOW, TZ)).toEqual({ done: 2, target: 3 });
		expect(weekProgress(ev, plan, FLOOR, NOW, TZ)).toEqual({ done: 2, target: 3 });
		expect(nextInCycle(ev, plan, LIFT)).toBe('B');
		expect(staleness(ev, plan, NOW, TZ).map((s) => [s.cycle, s.daysSince === null ? null : Math.round(s.daysSince)])).toEqual([
			['lift', 1], ['mob', null], ['run', null], ['floor', 1]
		]);
	});
});

describe('the week — one programme, the blocks that are on, and when it changed', () => {
	const at = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
	it('lifts on the last programme chosen, and has every practice on until a switch says otherwise', () => {
		expect(activeProgramme([])).toBeNull();
		expect(practicesOn([])).toEqual(['lift', 'yoga', 'mob', 'run']);
		const ev: LedgerEvent[] = [
			{ type: 'ProgrammeSelected', data: { programme: 'ab-fullbody-v1', at: at(9) } },
			{ type: 'BlockToggled', data: { block: 'yoga', on: false, at: at(5) } },
			{ type: 'ProgrammeSelected', data: { programme: 'her-12-v1', at: at(3) } },
			{ type: 'BlockToggled', data: { block: 'run', on: false, at: at(2) } },
			{ type: 'BlockToggled', data: { block: 'yoga', on: true, at: at(1) } }
		];
		expect(activeProgramme(ev)).toBe('her-12-v1');
		expect(practicesOn(ev)).toEqual(['lift', 'yoga', 'mob']);
		expect(practicesOn([{ type: 'BlockToggled', data: { block: 'lift', on: false, at: at(1) } }])).toEqual(['yoga', 'mob', 'run']);
	});
	it('reads a stored plan choice as one change to the week, and lists changes newest first', () => {
		const ev = [
			...raw('PlanSelected', { plan: 'ab-fullbody-v1', at: at(9) }),
			...raw('BlockToggled', { block: 'run', on: false, at: at(2) }),
			...raw('GoalSet', { practice: 'lift', at: at(2), sessions: 4 })
		];
		expect(weekChanges(ev)).toEqual([
			{ at: at(2), blocks: [{ block: 'run', on: false }], goals: [{ practice: 'lift', sessions: 4 }] },
			{ at: at(9), programme: 'ab-fullbody-v1', blocks: [{ block: 'yoga', on: true }, { block: 'mob', on: true }, { block: 'run', on: true }], goals: [] }
		]);
	});
	it('reads the rest between sets as the last one set, or nothing', () => {
		expect(restSeconds([])).toBeNull();
		expect(restSeconds([{ type: 'RestSet', data: { seconds: 90, at: at(2) } }, { type: 'RestSet', data: { seconds: 120, at: at(1) } }])).toBe(120);
	});
	it('folds goals to the last one said per practice', () => {
		expect(goals([])).toEqual({});
		const ev: LedgerEvent[] = [
			{ type: 'GoalSet', data: { practice: 'lift', at: at(3), sessions: 4 } },
			{ type: 'GoalSet', data: { practice: 'run', at: at(2), sessions: 2, minutes: 40 } },
			{ type: 'GoalSet', data: { practice: 'lift', at: at(1), sessions: 2 } }
		];
		expect(goals(ev)).toEqual({ lift: { sessions: 2 }, run: { sessions: 2, minutes: 40 } });
	});
});

describe('queue — one candidate per cycle, ranked', () => {
	const even = [
		...ledger('Goblet Squat', [{ daysAgo: 1, sets: [[35, 10]] }, { daysAgo: 3, sets: [[35, 10]], day: 'B', session: 'b' }]),
		...raw('RunLogged', { minutes: 30, at: new Date(NOW - 3 * DAY).toISOString() }),
		...raw('RunLogged', { minutes: 30, at: new Date(NOW - 5 * DAY).toISOString() }),
		...did('s1', 'S', 'mobility', 1), ...did('s2', 'S', 'mobility', 2)
	];
	const busy = [...ledger('Goblet Squat', [{ daysAgo: 1, sets: [[35, 10]] }, { daysAgo: 2, sets: [[35, 10]], day: 'B', session: 'b' }, { daysAgo: 3, sets: [[35, 10]], session: 'c' }])];
	it('offers every cycle once and says why in one line', () => {
		const q = queue([], plan, NOW, TZ);
		expect(q.map((c) => c.cycle)).toEqual(['mob', 'lift', 'run', 'floor']);
		expect(q.map((c) => c.workout.routine)).toEqual(['S', 'A', 'run', 'bw1']);
		expect(q.map((c) => c.discipline)).toEqual(['mobility', 'lift', 'run', 'bodyweight']);
		expect(q[1]).toMatchObject({ title: 'Squat & Shove', why: 'First session', due: true });
		expect(q[1]).toMatchObject({ week: 'lift', turn: true });
		expect(q[3]).toMatchObject({ title: 'Push & Squat', why: 'First session', due: true, week: 'lift', turn: false });
		expect(q[0]).toMatchObject({ week: 'mob', turn: true });
		expect(q.every((c) => c.why.length > 0 && c.minutes > 0)).toBe(true);
	});
	it('leads with what is owed, then what is stalest, then what is shortest', () => {
		const ev = [
			...ledger('Goblet Squat', [{ daysAgo: 1, sets: [[35, 10]] }]),
			...ledger('Chest Press', [{ daysAgo: 0, sets: [[45, 10]], day: 'B', session: 'b' }]),
			...raw('RunLogged', { minutes: 30, at: new Date(NOW - 3 * DAY).toISOString() })
		];
		expect(queue(ev, plan, NOW, TZ).map((c) => c.cycle)).toEqual(['mob', 'run', 'lift', 'floor']);
		expect(queue(even, plan, NOW, TZ).map((c) => c.cycle)).toEqual(['run', 'mob', 'lift', 'floor']);
	});
	it('keeps a floor with no share in the deck, last — never above anything owed — and lets it pay the same week', () => {
		const q = queue(busy, plan, NOW, TZ);
		expect(q.map((c) => c.cycle)).toEqual(['mob', 'run', 'lift', 'floor']);
		expect(q[3]).toMatchObject({ due: false, week: 'lift', turn: false });
		const paid = [...ledger('Goblet Squat', [{ daysAgo: 6, sets: [[35, 10]] }]), ...did('f1', 'bw1', 'bodyweight', 1), ...did('f2', 'bw1', 'bodyweight', 3)];
		const lift = queue(paid, plan, NOW, TZ).find((c) => c.cycle === 'lift')!;
		expect(lift).toMatchObject({ workout: { routine: 'B' }, due: false, why: '1 day since Push & Squat' });
		expect(queue(paid, plan, NOW, TZ).map((c) => c.cycle)).toEqual(['mob', 'run', 'lift', 'floor']);
	});
	it('says what the rule is about to move, in the grammar Today already speaks', () => {
		const back = [
			...ledger('Chest Press', [{ daysAgo: 4, sets: [[45, 12], [45, 12], [45, 10]], day: 'B', session: 'b' }]),
			...ledger('Goblet Squat', [{ daysAgo: 2, sets: [[35, 10]], session: 'a' }])
		];
		const lift = queue(back, plan, NOW, TZ).find((c) => c.cycle === 'lift')!;
		expect(lift.workout.routine).toBe('B');
		expect(lift.why).toBe('2 days since Squat & Shove · sets 1–2 go up on the Chest Press');
		const gone = [
			...ledger('Chest Press', [{ daysAgo: 16, sets: [[55, 10], [55, 10], [55, 10]], day: 'B', session: 'b' }]),
			...ledger('Goblet Squat', [{ daysAgo: 2, sets: [[35, 10]], session: 'a' }])
		];
		expect(queue(gone, plan, NOW, TZ).find((c) => c.cycle === 'lift')!.why).toBe('2 days since Squat & Shove · Chest Press comes back a size');
		const warn = [
			...ledger('Chest Press', [{ daysAgo: 12, sets: [[45, 10], [45, 10], [45, 10]], day: 'B', session: 'b' }]),
			...ledger('Goblet Squat', [{ daysAgo: 1, sets: [[35, 10], [35, 10], [35, 10]], session: 'a' }])
		];
		expect(queue(warn, plan, NOW, TZ).find((c) => c.cycle === 'lift')!.why).toBe('Re-entry haircut in 2 days · 1 day since Squat & Shove');
		const today = ledger('Goblet Squat', [{ daysAgo: 0, sets: [[35, 10]] }]);
		expect(queue(today, plan, NOW, TZ).find((c) => c.cycle === 'lift')!.why).toBe('Squat & Shove today');
		const elsewhere = did('o', 'X', 'mobility', 2, 'other');
		expect(queue(elsewhere, plan, NOW, TZ).find((c) => c.cycle === 'mob')!.why).toBe('2 days since Stretch');
	});
	it('deals a cycle’s class as its turn and the next routine behind it, never above it', () => {
		const yoga: Plan = {
			...plan,
			cycles: [{ id: 'yoga', title: 'Yoga', routines: ['Y'], target: 2, class: 'studio' }],
			routineInfo: { ...plan.routineInfo, Y: { title: 'Home flow', discipline: 'yoga' }, studio: { title: 'Yoga class', discipline: 'yoga' } },
			routines: { ...plan.routines, Y: [stretch] }
		};
		const q = queue([], yoga, NOW, TZ);
		expect(q.map((c) => [c.workout.routine, c.turn, c.due, c.week])).toEqual([['studio', true, true, 'yoga'], ['Y', false, true, 'yoga']]);
		expect(q[0]).toMatchObject({ title: 'Yoga class', minutes: 60, why: 'First session' });
		const once = did('c', 'studio', 'yoga', 1);
		expect(weekProgress(once, yoga, yoga.cycles[0], NOW, TZ)).toEqual({ done: 1, target: 2 });
		expect(queue(once, yoga, NOW, TZ)[0]).toMatchObject({ workout: { routine: 'studio' }, why: '1 day since Yoga class' });
		expect(nextInCycle(once, yoga, yoga.cycles[0])).toBe('Y'); // a class never turns the cycle
	});
	it('turns a cycle through a class it lists like any routine — a run, then boxing, then a run', () => {
		const cardio: Plan = {
			...plan,
			cycles: [{ id: 'run', title: 'Cardio', routines: ['run', 'boxing'], target: 2 }],
			routineInfo: { ...plan.routineInfo, boxing: { title: 'Boxing class', discipline: 'box' } }
		};
		const [cycle] = cardio.cycles;
		expect(nextInCycle([], cardio, cycle)).toBe('run');
		const ran = did('r', 'run', 'run', 3);
		expect(queue(ran, cardio, NOW, TZ)[0]).toMatchObject({ workout: { routine: 'boxing' }, title: 'Boxing class', discipline: 'box', minutes: 60, due: true });
		const both = [...ran, ...did('x', 'boxing', 'box', 1)];
		expect(nextInCycle(both, cardio, cycle)).toBe('run');
		expect(weekProgress(both, cardio, cycle, NOW, TZ)).toEqual({ done: 2, target: 2 });
		expect(dealByGroup(queue(both, cardio, NOW, TZ), cardio)[0]).toMatchObject({ week: 'run', keys: ['run', 'boxing'] });
	});
	it('counts a day with yoga as that day’s stretch — once a day, never on top of a stretch, never the other way', () => {
		const week: Plan = {
			...plan,
			cycles: [{ id: 'yoga', title: 'Yoga', routines: ['Y'], target: 1 }, { ...MOB, target: 6 }],
			routineInfo: { ...plan.routineInfo, Y: { title: 'Yoga class', discipline: 'yoga' } },
			routines: { ...plan.routines, Y: [stretch] }
		};
		const [yoga, mob] = week.cycles;
		const five = [2, 3, 4, 5, 6].flatMap((d) => did(`s${d}`, 'S', 'mobility', d));
		expect(weekProgress(five, week, mob, NOW, TZ)).toEqual({ done: 5, target: 6 });
		const all = [...five, ...did('y1', 'Y', 'yoga', 1)];
		expect(weekProgress(all, week, mob, NOW, TZ)).toEqual({ done: 6, target: 6 });
		expect(weekTally(all, week, NOW, TZ)).toEqual({ done: 6, asked: 6, gaps: [] }); // six sessions done, one stretch saved
		expect(weekProgress([...all, ...did('y1b', 'Y', 'yoga', 1)], week, mob, NOW, TZ).done).toBe(6);
		expect(weekProgress([...five, ...did('y2', 'Y', 'yoga', 2)], week, mob, NOW, TZ).done).toBe(5); // that day already had its stretch
		expect(weekProgress([...all, ...did('y8', 'Y', 'yoga', 8)], week, mob, NOW, TZ).done).toBe(6);
		expect(weekProgress(five, week, yoga, NOW, TZ)).toEqual({ done: 0, target: 1 }); // a stretch is not yoga
		const dealt = queue(all, week, NOW, TZ).find((c) => c.cycle === 'mob')!;
		expect(dealt).toMatchObject({ due: false, why: '1 day since Yoga class' });
		expect(nextInCycle(all, week, mob)).toBe('S');
		// a target already met by stretches alone asks what it always did
		expect(weekTally(all, { ...week, cycles: [yoga, { ...mob, target: 2 }] }, NOW, TZ)).toEqual({ done: 6, asked: 3, gaps: [] });
	});
	it('tucks an occasional thing away until it is done, and again eight weeks after', () => {
		const week: Plan = {
			...plan,
			routineInfo: { ...plan.routineInfo, climb: { title: 'Climbing', discipline: 'bodyweight', rare: true }, sculpt: { title: 'Sculpt', discipline: 'yoga', rare: true } }
		};
		const climbed = (daysAgo: number) => tuckedAway(did('c', 'climb', 'bodyweight', daysAgo), week, NOW);
		expect(tuckedAway([], week, NOW)).toEqual(['climb', 'sculpt']);
		expect(climbed(1)).toEqual(['sculpt']);
		expect(climbed(RECENT_DAYS - 1)).toEqual(['sculpt']);
		expect(climbed(RECENT_DAYS + 1)).toEqual(['climb', 'sculpt']);
		expect(tuckedAway(did('c', 'climb', 'bodyweight', 1).filter((e) => e.type !== 'SessionFinished'), week, NOW)).toEqual(['climb', 'sculpt']); // opened is not done
		const deck = queue([], week, NOW, TZ);
		const keys = (tucked: string[]) => dealByGroup(deck, week, tucked).flatMap((r) => r.keys);
		expect(keys([])).toEqual(expect.arrayContaining(['climb', 'sculpt']));
		expect(keys(['climb', 'sculpt'])).not.toContain('climb');
		expect(dealByGroup(deck, week, ['climb', 'sculpt']).map((r) => r.week)).not.toContain('yoga'); // nothing left in the row, no row
	});
	it('lays the deal out by practice — the gym and the floor one row, headed by the best candidate, in the deal’s order, what is off last', () => {
		const week = { ...plan, cycles: plan.cycles.filter((c) => c.id !== 'mob') };
		const deck = queue(even, week, NOW, TZ);
		const rows = dealByGroup(deck, week);
		// one row per week paid, each headed by the first candidate the deal has for it, in the deal's own order
		const firsts = deck.filter((c, k) => deck.findIndex((x) => x.week === c.week) === k);
		expect(rows.filter((r) => r.on).map((r) => [r.week, r.head!.workout.routine])).toEqual(firsts.map((c) => [c.week, c.workout.routine]));
		const strength = rows.find((r) => r.week === 'lift')!;
		expect([strength.disciplines, strength.keys]).toEqual([['lift', 'bodyweight'], ['A', 'B', 'bw1']]);
		expect(rows.at(-1)).toMatchObject({ week: 'mobility', on: false });
		expect(rows.at(-1)!.head).toBeUndefined();
	});
	it('tallies the week: every session in seven days against what the on cycles ask, and who is behind', () => {
		expect(weekTally([], plan, NOW, TZ)).toEqual({ done: 0, asked: 9, gaps: ['lift', 'stretch', 'run'] });
		expect(weekTally(even, plan, NOW, TZ)).toEqual({ done: 6, asked: 9, gaps: ['lift', 'stretch', 'run'] });
		expect(weekTally(busy, plan, NOW, TZ)).toEqual({ done: 3, asked: 9, gaps: ['stretch', 'run'] });
		const paid = [...busy, ...did('f', 'bw1', 'bodyweight', 8)];
		expect(weekTally(paid, plan, NOW, TZ).done).toBe(3); // eight days ago is last week
	});
});

describe('monthGrid', () => {
	const flat = (ev: LedgerEvent[]) => monthGrid(ev, NOW, TZ).weeks.flat();

	it('says what each session on a day was, in the order they happened', () => {
		const at = new Date(NOW - 2 * DAY).toISOString();
		const ev: LedgerEvent[] = [
			...did('st', 'S', 'mobility', 2),
			{ type: 'SessionStarted', data: { session: 'l', plan: 'p', discipline: 'lift', routine: 'A', at: new Date(Date.parse(at) + 3600000).toISOString(), mode: 'live' } }
		];
		// NOW is a Sunday: the grid ends on it, so two days ago is the 33rd of 35
		expect(flat(ev)[32].did).toEqual(['mobility', 'lift']);
		expect(flat(ev)[31].did).toEqual([]);
	});

	it('is five weeks of days, Monday first, ending on today', () => {
		const ev = [
			...ledger('Goblet Squat', [{ daysAgo: 2, sets: [[35, 10]] }, { daysAgo: 20, sets: [[35, 10]], session: 'old' }]),
			...raw('RunLogged', { minutes: 30, at: new Date(NOW - 5 * DAY).toISOString() })
		];
		const grid = monthGrid(ev, NOW, TZ);
		expect(grid.weekdays.join('')).toBe('MTWTFSS');
		expect(grid.weeks).toHaveLength(5);
		expect(grid.weeks.every((w) => w.length === 7)).toBe(true);
		const cells = grid.weeks.flat();
		expect(cells).toHaveLength(35);
		expect(cells[34]).toMatchObject({ today: true, date: 23 });
		expect(cells.filter((c) => c.today)).toHaveLength(1);
		expect(cells.every((c) => !c.future)).toBe(true);
		expect(cells[32].did).toEqual(['lift']);
		expect(cells[29].did).toEqual(['run']);
		expect(cells.filter((c) => c.did.includes('lift'))).toHaveLength(2);
		const strip = weekStrip(ev, NOW, TZ);
		expect(strip).toHaveLength(7);
		expect(strip[6]).toMatchObject({ today: true, date: 23 });
		expect(strip.map((c) => c.did)).toEqual([[], ['run'], [], [], ['lift'], [], []]);
		expect(strip).toEqual(cells.slice(28));
		expect(cells[14].did).toEqual(['lift']);
		expect(cells[0].label).toBe('Mon, Jul 20');
		expect(grid.span).toBe('Jul 20 – Aug 23');
	});

	it('greys the rest of this week, and only this week', () => {
		const mid = Date.parse('2026-08-19T18:00:00Z'); // a Wednesday
		const cells = monthGrid([], mid, TZ).weeks.flat();
		expect(cells.filter((c) => c.future)).toHaveLength(4); // Thu → Sun
		expect(cells[30]).toMatchObject({ today: true, future: false });
	});
});

describe('runs as sessions', () => {
	const at = new Date(NOW - 2 * DAY).toISOString();

	it('reads a retired RunLogged as a finished, backdated, one-entry run', () => {
		const ev = raw('RunLogged', { minutes: 32, at });
		const [s] = projectSessions(ev);
		expect(s.workout).toEqual({ routine: 'run' });
		expect(s.discipline).toBe('run');
		expect(s.minutes).toBe(32);
		expect(s.durations).toEqual([{ item: 'Run', index: 1, minutes: 32 }]);
		expect(s.mode).toBe('after');
		expect(s.finished).toBe(true);
		expect(s.rows).toEqual([]);
		expect(s.entries).toBe(1);
		expect(weekProgress(ev, plan, RUN, NOW, TZ).done).toBe(1);
		expect(weekProgress([...ev, ...raw('RunRemoved', { run: at, at })], plan, RUN, NOW, TZ).done).toBe(0);
	});
	it('keeps runs out of the lift rotation', () => {
		const ev = [...ledger('Goblet Squat', [{ daysAgo: 4, sets: [[35, 10]] }]), ...raw('RunLogged', { minutes: 30, at })];
		expect(nextInCycle(ev, plan, LIFT)).toBe('B');
	});
	it('counts prep entries without making them rows', () => {
		const ev: LedgerEvent[] = [
			{ type: 'SessionStarted', data: { session: 'x', plan: 'p', discipline: 'lift', routine: 'A', at, mode: 'live' } },
			{ type: 'EntryLogged', data: { session: 'x', item: 'Warm-up', index: 1, at, measure: { of: 'step' } } },
			{ type: 'EntryLogged', data: { session: 'x', item: 'Goblet Squat', index: 1, at, measure: { of: 'load', load: 35, reps: 10 } } },
			{ type: 'EntryLogged', data: { session: 'x', item: 'Plank', index: 1, at, measure: { of: 'hold', seconds: 20, target: 20 } } }
		];
		const [s] = projectSessions(ev);
		expect(s.prep).toBe(1);
		expect(s.entries).toBe(3);
		expect(s.workout).toEqual({ routine: 'A' });
		expect(s.mode).toBe('live');
		expect(s.rows).toEqual([
			{ item: 'Goblet Squat', sets: [{ of: 'load', load: 35, reps: 10 }], indices: [1] },
			{ item: 'Plank', sets: [{ of: 'hold', seconds: 20, target: 20 }], indices: [1] }
		]);
	});
});

describe('roundsFor — a circuit’s level, from its last finished session', () => {
	const squats: Exercise = { name: 'Squats', equip: '', tag: '', kind: 'reps', sets: 3, lo: 20, hi: 20, progress: { of: 'none' } };
	const card: Plan = {
		id: 'p', name: 'P', schedule: '',
		cycles: [{ id: 'lift', title: 'Lift', routines: ['A'], target: 3 }, { id: 'floor', title: 'Floor', routines: ['C'], target: 0, standsInFor: 'lift' }],
		routineInfo: { A: { title: 'Day A', discipline: 'lift' }, C: { title: 'Card', discipline: 'bodyweight', levels: [3, 5, 7], rest: 120 } },
		routines: { A: [goblet], C: [squats] }
	};
	const circuit = (session: string, daysAgo: number, rounds: number | undefined, counts: number[], finished = true): LedgerEvent[] => {
		const at = new Date(NOW - daysAgo * DAY).toISOString();
		return [
			{ type: 'SessionStarted', data: { session, plan: 'p', discipline: 'bodyweight', routine: 'C', at, mode: 'live', ...(rounds ? { rounds } : {}) } },
			...counts.map((n, k): LedgerEvent => ({ type: 'EntryLogged', data: { session, item: 'Squats', index: k + 1, at, measure: { of: 'reps', reps: n } } })),
			...(finished ? [{ type: 'SessionFinished', data: { session, at } } as LedgerEvent] : [])
		];
	};

	it('deals Level I to a circuit never done, and nothing to straight sets', () => {
		expect(roundsFor([], card, 'C')).toBe(3);
		expect(roundsFor([], card, 'A')).toBeUndefined();
	});
	it('goes up a level after every round in full, and stays after a short one', () => {
		expect(roundsFor(circuit('c1', 3, 3, [20, 20, 20]), card, 'C')).toBe(5);
		expect(roundsFor(circuit('c1', 3, 3, [20, 18, 20]), card, 'C')).toBe(3);
		expect(roundsFor([...circuit('c1', 6, 3, [20, 20, 20]), ...circuit('c2', 3, 5, [20, 20, 20])], card, 'C')).toBe(5);
		expect(roundsFor([...circuit('c1', 6, 5, [20, 20, 20, 20, 20]), ...circuit('c2', 3, 7, [20, 20, 20, 20, 20, 20, 20])], card, 'C')).toBe(7);
	});
	it('reads a session stamped with no rounds as Level I, and waits for a session to finish', () => {
		expect(roundsFor(circuit('c1', 3, undefined, [20, 20, 20]), card, 'C')).toBe(5);
		expect(roundsFor(circuit('c1', 0, 3, [20, 20, 20], false), card, 'C')).toBe(3);
	});
	it('is what the deal offers: the rounds on the workout and the level in the line', () => {
		const c = queue(circuit('c1', 3, 3, [20, 20, 20]), card, NOW, TZ).find((x) => x.cycle === 'floor')!;
		expect(c.workout).toEqual({ routine: 'C', rounds: 5 });
		expect(c.why).toBe('Level II · 5 rounds · 3 days since Card');
		expect(queue([], card, NOW, TZ).find((x) => x.cycle === 'lift')!.workout).toEqual({ routine: 'A' });
	});
});

describe('the split — strength at the gym and on the floor, one week between them', () => {
	const split = (gym: number, floor: number): Plan => ({
		...plan,
		cycles: plan.cycles.map((c) => (c.id === 'lift' ? { ...c, target: gym } : c.id === 'floor' ? { ...c, target: floor } : c))
	});
	const two = split(2, 1);
	const [gymC, , , floorC] = two.cycles;
	const gym = (session: string, daysAgo: number) => did(session, 'A', 'lift', daysAgo);
	const floor = (session: string, daysAgo: number) => did(session, 'bw1', 'bodyweight', daysAgo);
	const turn = (ev: LedgerEvent[], p = two) => turnOf(ev, p, p.cycles[0], NOW).id;

	it('pools the two: one count, the shares added up, whichever cycle you ask', () => {
		const ev = [...gym('g', 1), ...floor('f', 2)];
		expect(poolOf(two, floorC).map((c) => c.id)).toEqual(['lift', 'floor']);
		expect(poolOf(two, two.cycles[1]).map((c) => c.id)).toEqual(['mob']);
		expect(weekProgress(ev, two, gymC, NOW, TZ)).toEqual({ done: 2, target: 3 });
		expect(weekProgress(ev, two, floorC, NOW, TZ)).toEqual({ done: 2, target: 3 });
	});
	it('gives the turn to whichever is furthest behind its own share, and a tie to the one done longer ago', () => {
		expect(turn([])).toBe('lift');
		expect(turn(gym('g1', 1))).toBe('floor');
		expect(turn([...gym('g1', 2), ...floor('f1', 1)])).toBe('lift');
		expect(turn([...gym('g1', 3), ...gym('g2', 1)])).toBe('floor');
		expect(turn([...floor('f1', 3), ...floor('f2', 1)])).toBe('lift');
		expect(turnOf(gym('g1', 1), two, floorC, NOW).id).toBe('floor');
	});
	it('never gives the turn to a share of none — all at the gym, or all on the floor', () => {
		expect(turn([...gym('g1', 1), ...gym('g2', 2), ...gym('g3', 3)], plan)).toBe('lift');
		expect(turn([], split(0, 3))).toBe('floor');
		expect(turn([...floor('f1', 1), ...floor('f2', 2), ...floor('f3', 3)], split(0, 3))).toBe('floor');
	});
	it('ranks only the turn as owed; the other way to pay the week is dealt last, still due', () => {
		const q = queue(gym('g1', 1), two, NOW, TZ);
		expect(q.map((c) => c.cycle)).toEqual(['mob', 'run', 'floor', 'lift']);
		expect(q[2]).toMatchObject({ title: 'Push & Squat', due: true, week: 'lift', turn: true, why: '1 day since Squat & Shove' });
		expect(q[3]).toMatchObject({ due: true, week: 'lift', turn: false });
		expect(queue([], split(0, 3), NOW, TZ).map((c) => c.cycle).slice(-1)).toEqual(['lift']);
	});
	it('says strength is behind once, however it splits', () => {
		expect(weekTally([], two, NOW, TZ)).toEqual({ done: 0, asked: 9, gaps: ['lift', 'stretch', 'run'] });
		expect(weekTally([], split(0, 3), NOW, TZ).gaps).toEqual(['stretch', 'run', 'lift']);
	});
});

describe('a day is the day where the person is, not where the code runs', () => {
	const on = (session: string, routine: string, discipline: Discipline, at: string): LedgerEvent[] => [
		{ type: 'SessionStarted', data: { session, plan: 'p', discipline, routine, at, mode: 'live' } },
		{ type: 'SessionFinished', data: { session, at } }
	];
	// Friday in New York: yoga at 6 pm, a stretch at 9 pm — which is already Saturday in UTC
	const ev = [...on('y', 'Y', 'yoga', '2026-08-21T22:00:00Z'), ...on('s', 'S', 'mobility', '2026-08-22T01:00:00Z')];

	it('puts an evening session on its own day', () => {
		const days = (tz: string) => weekStrip(ev, NOW, tz).filter((c) => c.did.length).map((c) => [c.label, c.did]);
		expect(days(TZ)).toEqual([['Fri, Aug 21', ['yoga', 'mobility']]]);
		expect(days('UTC')).toEqual([['Fri, Aug 21', ['yoga']], ['Sat, Aug 22', ['mobility']]]);
	});
	it('does not pay a second stretch with yoga on a day that had one', () => {
		const mob = plan.cycles.find((c) => c.id === 'mob')!;
		expect(weekProgress(ev, plan, mob, NOW, TZ).done).toBe(1);
		expect(weekProgress(ev, plan, mob, NOW, 'UTC').done).toBe(2);
	});
	it('counts days, not hours, across a clock change', () => {
		const strip = weekStrip([], Date.parse('2026-11-03T04:30:00Z'), TZ); // Monday 11:30 pm, the day after the clocks went back
		expect(strip.map((c) => c.date)).toEqual([27, 28, 29, 30, 31, 1, 2]);
		expect(strip[6].today).toBe(true);
	});
});

describe('the plan the week runs on', () => {
	const at = new Date(NOW).toISOString();
	it('is the programme chosen, else the first shipped — with what this person set', () => {
		expect(currentPlan([]).id).toBe(DEFAULT_PROGRAMMES[0].id);
		expect(currentPlan([{ type: 'ProgrammeSelected', data: { programme: 'gone', at } }]).id).toBe(DEFAULT_PROGRAMMES[0].id);
		const ev: LedgerEvent[] = [
			{ type: 'ProgrammeSelected', data: { programme: DEFAULT_PROGRAMMES[1].id, at } },
			{ type: 'BlockToggled', data: { block: 'yoga', on: false, at } },
			{ type: 'RestSet', data: { seconds: 120, at } }
		];
		expect(currentPlan(ev)).toMatchObject({ id: DEFAULT_PROGRAMMES[1].id, rest: 120 });
		expect(currentPlan(ev).cycles.map((c) => c.id)).not.toContain('yoga');
		expect(currentPlan(ev)).toEqual(planFor(ev, DEFAULT_PROGRAMMES[1]));
	});
});
