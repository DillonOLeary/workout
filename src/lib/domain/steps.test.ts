import { describe, expect, it } from 'vitest';
import { entryKey } from './events';
import {
	estimateMinutes,
	loggedOutside,
	onSecondSide,
	positionLabel,
	restUntil,
	routineExercises,
	runStart,
	sessionProgress,
	sessionSections,
	sessionSteps,
	setWord,
	skipSpan,
	stepName,
	type Entry
} from './steps';
import type { Plan } from './plan';
import { SHIPPED_PLANS } from './plans';

const NOW = Date.parse('2026-08-25T18:00:00Z');
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const A = { routine: 'A' };
const S = { routine: 'S' };
const RUN = { routine: 'run' };

const plan: Plan = {
	id: 'p',
	name: 'P',
	schedule: '',
	rest: 60,
	cooldown: ['Stretch A', 'Stretch B'],
	cycles: [
		{ id: 'lift', title: 'Lift', routines: ['A'], target: 3 },
		{ id: 'mob', title: 'Stretch', routines: ['S'], target: 3 },
		{ id: 'run', title: 'Run', routines: ['run'], target: 3 }
	],
	routineInfo: {
		A: { title: 'Day A', discipline: 'lift', warmup: ['Bike 5 min', 'Squats ×10'] },
		S: { title: 'Stretch', discipline: 'mobility', warmup: [], cooldown: [] },
		run: {
			title: 'Easy run',
			discipline: 'run',
			warmup: [{ name: 'Easy jog', minutes: 3 }, { name: 'Carioca', seconds: 30, each: true }],
			cooldown: [{ name: 'Walk', minutes: 3 }]
		}
	},
	routines: {
		A: [
			{ name: 'Goblet Squat', equip: '', tag: '', kind: 'load', sets: 3, lo: 6, hi: 12, progress: { of: 'size', start: 35, inc: 5 } },
			{ name: 'Plank', equip: '', tag: '', kind: 'hold', sets: 2, lo: 10, hi: 20, progress: { of: 'time', inc: 5 }, rest: 30 }
		],
		S: [
			{ name: 'Calf stretch', equip: 'Mat', tag: '', kind: 'hold', sets: 2, lo: 45, hi: 45, progress: { of: 'none' }, side: 'sets', rest: 10 },
			{ name: 'Hip flexor stretch', equip: 'Mat', tag: '', kind: 'hold', sets: 2, lo: 45, hi: 45, progress: { of: 'none' }, side: 'sets', rest: 10 }
		],
		run: [{ name: 'Easy run', equip: 'Shoes', tag: 'Run', kind: 'run', sets: 1, lo: 30, hi: 30, progress: { of: 'none' } }]
	}
};

const entry = (item: string, index: number, at: string, measure: Entry['measure'] = { of: 'step' }): Entry => ({
	session: 's', item, index, at, measure
});

describe('sessionSteps', () => {
	it('walks warm-up, every set, then the cooldown — a rest is a clock, not a step', () => {
		const steps = sessionSteps(plan, A);
		expect(steps.map((s) => s.label)).toEqual([
			'STEP 1', 'STEP 2',
			'SET 1', 'SET 2', 'SET 3',
			'HOLD 1', 'HOLD 2',
			'STEP 1', 'STEP 2'
		]);
		expect(steps.map((s) => s.section)[2]).toBe('Goblet Squat');
		expect(steps[0].key).toBe(entryKey('Warm-up', 1));
		expect(steps[steps.length - 1].key).toBe(entryKey('Cooldown', 2));
		expect(steps.slice(2, 5).map((s) => s.estimate)).toEqual([45, 105, 105]);
		expect(steps.slice(5, 7).map((s) => s.estimate)).toEqual([20, 50]);
	});
	it('makes the run routine warm-up · run · cooldown, timed items counting down once per side', () => {
		const steps = sessionSteps(plan, RUN);
		expect(steps.map((s) => s.label)).toEqual(['STEP 1', 'STEP 2 · L', 'STEP 3 · R', 'RUN', 'STEP 1']);
		expect(steps.map((s) => s.kind)).toEqual(['timed', 'timed', 'timed', 'run', 'timed']);
		expect(steps.map((s) => s.section)).toEqual(['Warm-up', 'Warm-up', 'Warm-up', 'Easy run', 'Cooldown']);
		expect(steps[0]).toMatchObject({ text: 'Easy jog · 3 min', name: 'Easy jog', seconds: 180, estimate: 180 });
		expect(steps[1]).toMatchObject({ text: 'Carioca · 30s', seconds: 30, key: entryKey('Warm-up', 2) });
		expect(steps[3]).toMatchObject({ kind: 'run', minutes: 30, item: 'Easy run', index: 1, estimate: 1800 });
		const bare: Plan = { ...plan, routineInfo: { ...plan.routineInfo, run: { title: 'Run', discipline: 'run' } }, cooldown: undefined };
		expect(sessionSteps(bare, RUN).map((s) => s.label)).toEqual(['RUN']);
	});
	it('walks a stretch in the cooldown as holds in its own section, logged like one — and never as "outside" the routine', () => {
		const calf = plan.routines.S[0];
		const p: Plan = { ...plan, cooldown: [calf, 'Walk it off'] };
		const steps = sessionSteps(p, A);
		const tail = steps.slice(-3);
		expect(tail.map((s) => [s.kind, s.section, s.item, s.index, s.label])).toEqual([
			['set', 'Calf stretch', 'Calf stretch', 1, 'HOLD 1 · L'],
			['set', 'Calf stretch', 'Calf stretch', 2, 'HOLD 2 · R'],
			['prep', 'Cooldown', 'Cooldown', 1, 'STEP 1']
		]);
		expect(tail[0].kind === 'set' && tail[0].ex).toEqual(calf);
		const logged = [entry('Calf stretch', 1, iso(0), { of: 'hold', seconds: 45, target: 45 })];
		expect(loggedOutside(p, A, logged)).toEqual([]);
		expect(loggedOutside(plan, A, logged), 'the same hold on a plan whose cooldown is prose is an extra').toEqual(['Calf stretch']);
	});

	it('ticks a counted warm-up line like a sentence, and keeps its name for the figure', () => {
		const p: Plan = { ...plan, routineInfo: { ...plan.routineInfo, A: { title: 'A', discipline: 'lift', warmup: [{ name: 'Sun Salutation A', reps: 3 }] } } };
		expect(sessionSteps(p, A)[0]).toMatchObject({ kind: 'prep', text: 'Sun Salutation A × 3', name: 'Sun Salutation A', estimate: 75 });
		expect('name' in sessionSteps(plan, A)[0]).toBe(false);
	});
	it('estimates from the steps themselves', () => {
		// 2×75 + (45 + 105 + 105) + (20 + 50) + 2×60 = 595s ≈ 10 min
		expect(estimateMinutes(sessionSteps(plan, A))).toBe(10);
		// 180 + 30 + 30 + 1800 + 180 = 2220s = 37 min
		expect(estimateMinutes(sessionSteps(plan, RUN))).toBe(37);
	});
	it('gives an unknown routine nothing', () => {
		expect(sessionSteps(plan, { routine: 'Z' })).toEqual([]);
		expect(sessionSteps(undefined, A)).toEqual([]);
	});
	it('appends an added exercise as a section after the plan, once, from any routine', () => {
		const steps = sessionSteps(plan, A, ['Calf stretch', 'Calf stretch', 'Goblet Squat', 'Nope']);
		expect(steps.slice(-2).map((s) => s.label)).toEqual(['HOLD 1 · L', 'HOLD 2 · R']);
		expect(steps.filter((s) => s.section === 'Calf stretch')).toHaveLength(2);
		expect(steps.filter((s) => s.section === 'Goblet Squat')).toHaveLength(3);
		expect(sessionSteps(plan, RUN, ['Calf stretch']).slice(-1)[0].section).toBe('Calf stretch');
	});
	it('finds what a session logged outside its routine, so a reload keeps the section', () => {
		const logged = [
			entry('Goblet Squat', 1, iso(0), { of: 'load', load: 35, reps: 10 }),
			entry('Calf stretch', 1, iso(0), { of: 'hold', seconds: 45, target: 45 }),
			entry('Calf stretch', 2, iso(0), { of: 'hold', seconds: 45, target: 45 }),
			entry('Warm-up', 1, iso(0))
		];
		expect(loggedOutside(plan, A, logged)).toEqual(['Calf stretch']);
		expect(loggedOutside(plan, S, logged)).toEqual(['Goblet Squat']);
		expect(routineExercises(plan, RUN).map((e) => e.kind)).toEqual(['run']);
		expect(routineExercises(plan, { routine: 'Z' })).toEqual([]);
	});
	it('carries only what its kind needs', () => {
		for (const s of sessionSteps(plan, RUN)) {
			if (s.kind === 'timed') expect(s.seconds).toBeGreaterThan(0);
			if (s.kind === 'run') expect(s.minutes).toBe(30);
			expect('ex' in s).toBe(s.kind === 'set' || s.kind === 'run');
		}
	});
});

describe('sessionProgress', () => {
	const steps = sessionSteps(plan, A);
	it('starts at step one with nothing done', () => {
		const p = sessionProgress(steps, []);
		expect(p.current).toBe(0);
		expect(p.done.size).toBe(0);
	});
	it('lands on the next set right after a set — the rest runs under it', () => {
		const set1 = [entry('Warm-up', 1, iso(300000)), entry('Warm-up', 2, iso(240000)), entry('Goblet Squat', 1, iso(10000), { of: 'load', load: 35, reps: 10 })];
		expect(sessionProgress(steps, set1).current).toBe(3); // SET 2
		expect(sessionProgress(steps, set1).sets).toBe(1);
	});
	it('walks past a skipped step, and is finished when every step is logged or skipped', () => {
		const skipped = new Set(steps.filter((s) => s.section === 'Goblet Squat').map((s) => s.key));
		expect(sessionProgress(steps, [], skipped).current).toBe(0);
		const warm = [entry('Warm-up', 1, iso(0)), entry('Warm-up', 2, iso(0))];
		expect(sessionProgress(steps, warm, skipped).current).toBe(5); // Plank, hold 1
		expect(sessionProgress(steps, warm, new Set(steps.slice(2).map((s) => s.key))).current).toBe(steps.length);
		expect(sessionProgress(steps, warm, skipped).done.size).toBe(2);
	});
	it('is finished when every step is', () => {
		const all: Entry[] = steps.map((s) =>
			entry(s.item, s.index, iso(0), s.kind === 'set' ? (s.ex.kind === 'hold' ? { of: 'hold', seconds: 10 } : { of: 'load', load: 35, reps: 10 }) : { of: 'step' })
		);
		const p = sessionProgress(steps, all);
		expect(p.current).toBe(steps.length);
		expect(p.sets).toBe(5);
	});
	it('starts the run clock when the step before it ended, else at the session', () => {
		const run = sessionSteps(plan, RUN);
		const jogged = [entry('Warm-up', 3, iso(30000))];
		expect(runStart(run, 3, jogged, iso(600000))).toBe(NOW - 30000);
		expect(runStart(run, 3, [], iso(600000))).toBe(NOW - 600000);
	});
});

describe('restUntil — the clock under the next set', () => {
	const steps = sessionSteps(plan, A);
	it('counts from the previous set’s own timestamp, local or not', () => {
		const set1 = [entry('Goblet Squat', 1, iso(10000), { of: 'load', load: 35, reps: 10 })];
		expect(restUntil(steps[3], set1)).toBe(NOW - 10000 + 60000); // SET 2: 60s from set 1
		expect(restUntil(steps[6], [entry('Plank', 1, iso(0), { of: 'hold', seconds: 10 })])).toBe(NOW + 30000);
	});
	it('has nothing to wait for on set 1, or when the set before never landed', () => {
		expect(restUntil(steps[2], [])).toBeNull();
		expect(restUntil(steps[3], [])).toBeNull();
		expect(restUntil(steps[0], [])).toBeNull();
	});
});

describe('positionLabel — where you are, the way the crumb says it', () => {
	it('counts sets across the session and prep within its section', () => {
		const steps = sessionSteps(plan, A);
		expect(positionLabel(0, steps)).toBe('Warm-up 1/2');
		expect(positionLabel(3, steps)).toBe('Set 2/5');
		expect(positionLabel(6, steps)).toBe('Set 5/5');
		expect(positionLabel(8, steps)).toBe('Cooldown 2/2');
		expect(positionLabel(9, steps)).toBe('Done');
		expect(positionLabel(3, sessionSteps(plan, RUN))).toBe('Run');
		expect(positionLabel(1, sessionSteps(plan, S))).toBe('Hold 2/4');
	});
});

describe('sessionSections — the map, and where ‹ / › land', () => {
	const steps = sessionSteps(plan, A);
	it('lists the parts in walking order, each landing on its first open step, else its first', () => {
		const done = sessionProgress(steps, [entry('Warm-up', 1, iso(0)), entry('Warm-up', 2, iso(0)), entry('Goblet Squat', 1, iso(0), { of: 'load', load: 35, reps: 10 })]).done;
		expect(sessionSections(steps, done)).toEqual([
			{ name: 'Warm-up', first: 0, land: 0, steps: 2, done: 2, skipped: 0 },
			{ name: 'Goblet Squat', first: 2, land: 3, steps: 3, done: 1, skipped: 0 },
			{ name: 'Plank', first: 5, land: 5, steps: 2, done: 0, skipped: 0 },
			{ name: 'Cooldown', first: 7, land: 7, steps: 2, done: 0, skipped: 0 }
		]);
	});
	it('keeps a part whole when a stretch falls between its lines', () => {
		const split = sessionSteps({ ...plan, cooldown: ['Breathe', plan.routines.S[0], 'Lie down'] }, A);
		const map = sessionSections(split, new Set([entryKey('Cooldown', 1)]));
		expect(map.map((s) => s.name)).toEqual(['Warm-up', 'Goblet Squat', 'Plank', 'Cooldown', 'Calf stretch']);
		expect(map[3]).toEqual({ name: 'Cooldown', first: 7, land: 10, steps: 2, done: 1, skipped: 0 });
	});
	it('counts a skipped step apart from a done one, and lands past it', () => {
		const map = sessionSections(steps, new Set([entryKey('Goblet Squat', 1)]), new Set([entryKey('Goblet Squat', 2)]));
		expect(map[1]).toEqual({ name: 'Goblet Squat', first: 2, land: 4, steps: 3, done: 1, skipped: 1 });
	});
});

describe('stepName — a step the way a sentence says it', () => {
	it('names a set, a hold, the run and a prep step', () => {
		const steps = sessionSteps(plan, A);
		expect(stepName(steps[0])).toBe('warm-up · step 1');
		expect(stepName(steps[3])).toBe('Goblet Squat · set 2');
		expect(stepName(steps[5])).toBe('Plank · hold 1');
		expect(stepName(sessionSteps(plan, RUN)[3])).toBe('the run');
	});
});

describe('a flow — one clock, no rests', () => {
	it('walks every pose of a shipped flow straight through, both sides back to back, with no clock between', () => {
		const plan = SHIPPED_PLANS[0];
		const steps = sessionSteps(plan, { routine: 'hips' });
		expect(steps.filter((s) => s.kind === 'set' && s.rest)).toEqual([]);
		expect(steps.every((s) => s.kind === 'set' || s.kind === 'timed')).toBe(true);
		expect(steps.filter((s) => s.section === 'Low Lunge').map((s) => s.label)).toEqual(['HOLD 1 · L', 'HOLD 2 · R']);
		expect(estimateMinutes(steps)).toBeGreaterThanOrEqual(15);
		expect(estimateMinutes(steps)).toBeLessThanOrEqual(25);
	});
	it('keeps the short things short: the stretch flow under ten minutes, home under twenty, a gym day under the hour', () => {
		const minutes = (routine: string) => estimateMinutes(sessionSteps(SHIPPED_PLANS[0], { routine }));
		expect(sessionSteps(SHIPPED_PLANS[0], { routine: 'flow' }).filter((s) => s.kind === 'set' && s.rest)).toEqual([]);
		expect(minutes('flow')).toBeLessThanOrEqual(10);
		expect(minutes('home')).toBeLessThanOrEqual(20);
		for (const day of ['A', 'B']) expect(minutes(day)).toBeLessThanOrEqual(60);
	});
});

describe('a circuit — every exercise once a round, the rest between rounds', () => {
	const squats = { name: 'Squats', equip: 'Floor', tag: 'Squat', kind: 'reps', sets: 3, lo: 20, hi: 20, progress: { of: 'none' } } as const;
	const vhold = { name: 'V Hold', equip: 'Floor', tag: 'Core', kind: 'hold', sets: 3, lo: 20, hi: 20, progress: { of: 'none' } } as const;
	const lunges = { name: 'Lunges', equip: 'Floor', tag: 'Lunge', kind: 'reps', sets: 3, lo: 20, hi: 20, progress: { of: 'none' }, rest: 20 } as const;
	const card: Plan = {
		id: 'c', name: 'C', schedule: '', rest: 90,
		cycles: [{ id: 'floor', title: 'Floor', routines: ['circuit', 'classic'], target: 0 }],
		routineInfo: {
			circuit: { title: 'Invicta', discipline: 'bodyweight', levels: [3, 5, 7], rest: 120, warmup: [], cooldown: [] },
			classic: { title: 'The Giant', discipline: 'bodyweight', rest: 120, warmup: [], cooldown: [] }
		},
		routines: { circuit: [squats, vhold], classic: [lunges, squats] }
	};

	it('goes round by round at the rounds it was dealt, Level I when it was dealt none', () => {
		const steps = sessionSteps(card, { routine: 'circuit', rounds: 5 });
		expect(steps.map((s) => s.key)).toEqual(
			[1, 2, 3, 4, 5].flatMap((r) => [entryKey('Squats', r), entryKey('V Hold', r)])
		);
		expect(steps.map((s) => s.section).slice(0, 4)).toEqual(['Round 1', 'Round 1', 'Round 2', 'Round 2']);
		expect(steps[0].label).toBe('Squats');
		expect(sessionSteps(card, { routine: 'circuit' })).toHaveLength(6);
		expect(routineExercises(card, { routine: 'circuit', rounds: 7 }).map((ex) => ex.sets)).toEqual([7, 7]);
	});
	it('rests only before a new round, from the last station of the one before', () => {
		const steps = sessionSteps(card, { routine: 'circuit', rounds: 3 });
		const held = [entry('V Hold', 1, iso(5000), { of: 'hold', seconds: 20, target: 20 })];
		expect(restUntil(steps[1], held)).toBeNull();
		expect(restUntil(steps[2], held)).toBe(NOW - 5000 + 120000);
		expect(steps.map((s) => s.estimate)).toEqual([45, 20, 165, 20, 165, 20]);
	});
	it('skips one exercise of a round and leaves the rest of the round — straight sets skip what is left of the exercise', () => {
		const round = sessionSteps(card, { routine: 'circuit', rounds: 3 });
		expect(skipSpan(round, 2)).toEqual([entryKey('Squats', 2)]);
		const straight = sessionSteps(card, { routine: 'classic' });
		expect(skipSpan(straight, 0)).toEqual([1, 2, 3].map((n) => entryKey('Lunges', n)));
		expect(skipSpan(straight, 1, new Set([entryKey('Lunges', 3)]))).toEqual([entryKey('Lunges', 2)]);
		expect(skipSpan(straight, 99)).toEqual([]);
	});
	it('says where you are by the round', () => {
		const steps = sessionSteps(card, { routine: 'circuit', rounds: 5 });
		expect(positionLabel(2, steps)).toBe('Round 2/5');
		expect(stepName(steps[3])).toBe('V Hold · round 2');
	});
	it('times the part rest between exercises of straight sets, the exercise’s own between its sets', () => {
		const steps = sessionSteps(card, { routine: 'classic' });
		expect(steps.map((s) => s.label)).toEqual(['SET 1', 'SET 2', 'SET 3', 'SET 1', 'SET 2', 'SET 3']);
		const third = [entry('Lunges', 3, iso(0), { of: 'reps', reps: 20 })];
		expect(restUntil(steps[3], third)).toBe(NOW + 120000);
		expect(restUntil(steps[2], [entry('Lunges', 2, iso(0), { of: 'reps', reps: 20 })])).toBe(NOW + 20000);
		expect(sessionSteps(card, { routine: 'classic', rounds: 5 })).toHaveLength(6);
	});
});

describe('a flow that moves', () => {
	const week = SHIPPED_PLANS[0];
	const flow = sessionSteps(week, { routine: 'flow' }), holds = sessionSteps(week, { routine: 'S' }), gym = sessionSteps(week, A);
	it('calls a move a move and a hold a hold, and counts them as moves', () => {
		expect(flow.map((s) => s.label)).toEqual(['MOVE 1', 'MOVE 1', 'HOLD 1 · L', 'HOLD 2 · R', 'HOLD 1', 'MOVE 1', 'MOVE 1', 'MOVE 1']);
		expect([flow, holds, gym].map(setWord)).toEqual(['Move', 'Hold', 'Set']);
		expect(positionLabel(2, flow)).toBe('Move 3/8');
	});
	it('turns the figure round for the second side only', () => {
		expect(flow.map(onSecondSide)).toEqual([false, false, false, true, false, false, false, false]);
		expect(onSecondSide(undefined)).toBe(false);
	});
	it('the gym warm-up names the lift it warms up, so its figure shows it', () => {
		expect(gym.slice(0, 3).map((s) => (s.kind === 'prep' ? [s.name, s.text] : null))).toEqual([
			['Easy start', '3–5 min easy: bike, row or a brisk walk'], ['Goblet Squat', 'Goblet Squat × 10, no weight'], ['Goblet Squat', 'Goblet Squat × 8, half the weight']
		]);
		expect(gym[1].note).toBeTruthy();
	});
});
