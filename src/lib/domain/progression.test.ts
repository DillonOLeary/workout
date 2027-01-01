import { describe, expect, it } from 'vitest';
import type { Measure } from './measure';
import type { Exercise } from './plan';
import {
	REENTRY_DAYS,
	atCeiling,
	anySetEarned,
	bumpCount,
	bumpHeld,
	bumpLoad,
	bumpMiles,
	daysUntilReentry,
	levelIndex,
	nextRounds,
	nextSet,
	roundsDone,
	suggest,
	type History
} from './progression';

const DAY = 86400000;
const NOW = Date.parse('2026-08-23T18:00:00Z');

const load = (w: number, r: number): Measure => ({ of: 'load', load: w, reps: r });
const hold = (s: number, target?: number): Measure => ({ of: 'hold', seconds: s, ...(target !== undefined ? { target } : {}) });
const reps = (r: number): Measure => ({ of: 'reps', reps: r });

const hist = (entries: { daysAgo: number; sets: Measure[] }[]): History =>
	entries.map((e) => {
		const at = new Date(NOW - e.daysAgo * DAY).toISOString();
		return { at, sets: e.sets };
	});
const one = (daysAgo: number, ...sets: Measure[]) => hist([{ daysAgo, sets }]);

const goblet: Exercise = { name: 'Goblet Squat', equip: '', tag: '', kind: 'load', sets: 3, lo: 6, hi: 12, progress: { of: 'size', start: 35, inc: 5, rack: 'dumbbell' } };
const rdl: Exercise = { ...goblet, name: 'Romanian Deadlift', progress: { of: 'size', start: 40, inc: 5, rack: 'dumbbell', each: true } };
const press: Exercise = { name: 'Chest Press', equip: '', tag: '', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 45, inc: 5 } };
const plank: Exercise = { name: 'Long-Lever Plank', equip: '', tag: '', kind: 'hold', sets: 3, lo: 10, hi: 20, progress: { of: 'time', inc: 5 } };
const copenhagen: Exercise = { name: 'Copenhagen Plank', equip: '', tag: '', kind: 'reps', sets: 2, lo: 5, hi: 15, progress: { of: 'count' }, side: 'sets' };
const stretch: Exercise = { name: 'Calf stretch', equip: '', tag: '', kind: 'hold', sets: 2, lo: 45, hi: 45, progress: { of: 'none' }, side: 'sets' };
const pushup: Exercise = { name: 'Push-up', equip: '', tag: '', kind: 'reps', sets: 2, lo: 8, hi: 15, progress: { of: 'variant', ladder: ['Incline push-up', 'Push-up', 'Decline push-up'] } };
const run: Exercise = { name: 'Easy run', equip: '', tag: '', kind: 'run', sets: 1, lo: 30, hi: 30, progress: { of: 'none' } };

const weights = (ex: Exercise, h: History) => {
	const s = suggest(h, ex, NOW);
	return s.kind === 'load' ? s.sets.map((x) => x.weight) : [];
};
const reasons = (ex: Exercise, h: History) => {
	const s = suggest(h, ex, NOW);
	return s.kind === 'load' ? s.sets.map((x) => x.reason) : [];
};
const loaded = (ex: Exercise, h: History) => {
	const s = suggest(h, ex, NOW);
	if (s.kind !== 'load') throw new Error('expected a load suggestion');
	return s;
};
const counted = (ex: Exercise, h: History) => {
	const s = suggest(h, ex, NOW);
	if (s.kind !== 'count') throw new Error('expected a count suggestion');
	return s;
};

describe('suggest — first time', () => {
	it('starts every set at the plan weight, snapped to the rack', () => {
		const s = loaded({ ...goblet, progress: { of: 'size', start: 37, inc: 5, rack: 'dumbbell' } }, []);
		expect(s.reason).toBe('start');
		expect(s.sets.map((x) => x.weight)).toEqual([35, 35, 35]);
		expect(s.sets.map((x) => x.reps)).toEqual([6, 6, 6]);
		expect(s.daysSince).toBeNull();
		expect(loaded(press, []).weight).toBe(45);
	});
	it('starts a hold and a count at the bottom of the range', () => {
		expect(suggest([], plank, NOW)).toEqual({ kind: 'count', sets: [{ count: 10, reason: 'start' }, { count: 10, reason: 'start' }, { count: 10, reason: 'start' }], ceiling: false, daysSince: null });
		expect(counted(copenhagen, []).sets.map((x) => x.count)).toEqual([5, 5]);
	});
});

describe('suggest — each set climbs on its own', () => {
	const h = one(3, load(35, 12), load(35, 9), load(35, 5));
	it('raises only the set that reached the top of the range', () => {
		const s = loaded(goblet, h);
		expect(s.sets).toEqual([
			{ weight: 40, reason: 'increase', reps: 6, missed: false },
			{ weight: 35, reason: 'hold', reps: 10, missed: false },
			{ weight: 35, reason: 'hold', reps: 6, missed: true }
		]);
		expect(s.reason).toBe('increase');
		expect(s.up).toBe(true);
		expect(s.down).toBe(false);
		expect(Math.round(s.daysSince!)).toBe(3);
	});
	it('sweeps every set up, per hand where the lift is per hand', () => {
		expect(weights(rdl, one(2, load(40, 12), load(40, 12), load(40, 12)))).toEqual([45, 45, 45]);
	});
	it('steps a machine by inc where there is no rack', () => {
		expect(weights(press, one(2, load(45, 12), load(45, 12), load(45, 10)))).toEqual([50, 50, 45]);
	});
	it('asks a weight that holds for one rep more than last time, up to the top of the range', () => {
		const s = loaded(goblet, one(2, load(35, 10), load(35, 9), load(35, 8)));
		expect(s.reason).toBe('hold');
		expect(s.sets.map((x) => x.reps)).toEqual([11, 10, 9]);
		// the stall it ends: 35 × 10 logged as offered, session after session, never reached 12 — now each session asks for the next rep
		let h = one(2, load(35, 10), load(35, 10), load(35, 10));
		for (const at of [11, 12]) {
			expect(loaded(goblet, h).sets.map((x) => x.reps)).toEqual([at, at, at]);
			h = one(2, load(35, at), load(35, at), load(35, at));
		}
		expect(weights(goblet, h)).toEqual([40, 40, 40]);
	});
	it('lets a missing set follow the one before it', () => {
		expect(reasons(goblet, one(2, load(35, 12)))).toEqual(['increase', 'increase', 'increase']);
		expect(weights(goblet, one(2, load(35, 12)))).toEqual([40, 40, 40]);
	});
	it('reads a set at its own weight when the load moved mid-exercise', () => {
		const h2 = one(2, load(45, 5), load(35, 12), load(35, 12));
		expect(weights(goblet, h2)).toEqual([45, 40, 40]);
		expect(loaded(goblet, h2).sets[0].missed).toBe(true);
	});
});

describe('suggest — misses', () => {
	it('warns after one miss and holds', () => {
		const s = loaded(goblet, one(2, load(35, 8), load(35, 8), load(35, 5)));
		expect(s.sets[2]).toEqual({ weight: 35, reason: 'hold', reps: 6, missed: true });
		expect(s.down).toBe(false);
	});
	it('backs the set off one size after two misses at one weight within the window', () => {
		const s = loaded(goblet, hist([
			{ daysAgo: 3, sets: [load(35, 8), load(35, 8), load(35, 5)] },
			{ daysAgo: 10, sets: [load(35, 8), load(35, 8), load(35, 4)] }
		]));
		expect(s.sets[2]).toEqual({ weight: 30, reason: 'adjust', reps: 6, missed: false });
		expect(s.reason).toBe('adjust');
		expect(s.down).toBe(true);
	});
	it('treats a different weight as a fresh streak', () => {
		const h = hist([
			{ daysAgo: 3, sets: [load(35, 8), load(35, 8), load(35, 5)] },
			{ daysAgo: 10, sets: [load(40, 8), load(40, 8), load(40, 4)] }
		]);
		expect(reasons(goblet, h)[2]).toBe('hold');
	});
	it('does not chain misses across more than the window', () => {
		const h = hist([
			{ daysAgo: 3, sets: [load(35, 8), load(35, 8), load(35, 5)] },
			{ daysAgo: 3 + REENTRY_DAYS + 3, sets: [load(35, 8), load(35, 8), load(35, 4)] }
		]);
		expect(reasons(goblet, h)[2]).toBe('hold');
	});
	it('cannot back off below the bottom of the rack', () => {
		const h = hist([
			{ daysAgo: 3, sets: [load(2.5, 5), load(2.5, 5), load(2.5, 5)] },
			{ daysAgo: 6, sets: [load(2.5, 5), load(2.5, 5), load(2.5, 5)] }
		]);
		expect(loaded(goblet, h).sets.every((x) => x.reason === 'hold' && x.missed)).toBe(true);
	});
});

describe('suggest — re-entry', () => {
	it('comes back one size lighter on every set after a fortnight away', () => {
		const s = loaded(goblet, one(15, load(45, 10), load(45, 10), load(45, 10)));
		expect(s.sets.map((x) => x.weight)).toEqual([40, 40, 40]);
		expect(s.reason).toBe('reentry');
		expect(s.down).toBe(true);
		expect(s.sets.map((x) => x.reps)).toEqual([6, 6, 6]);
	});
	it('never goes below the starting weight, and never up to it', () => {
		const s1 = loaded(goblet, one(20, load(35, 10), load(35, 10), load(35, 10)));
		expect(s1.sets.map((x) => x.weight)).toEqual([35, 35, 35]);
		expect(s1.reason).toBe('hold');
		const below = loaded(press, one(20, load(30, 10), load(30, 10), load(30, 10)));
		expect(below.sets.map((x) => x.weight)).toEqual([30, 30, 30]);
		expect(below.reason).toBe('hold');
	});
	it('counts the days of runway before the haircut, never below one', () => {
		expect(daysUntilReentry(11)).toBe(3);
		expect(daysUntilReentry(13.2)).toBe(1);
		expect(daysUntilReentry(14)).toBe(1);
	});
});

describe('suggest — holds and counts', () => {
	it('carries last time’s reps for a bodyweight movement, capped at the top', () => {
		const s = suggest(one(2, reps(8), reps(20)), copenhagen, NOW);
		expect(s.kind).toBe('count');
		expect(s.sets).toEqual([{ count: 8, reason: 'hold' }, { count: 15, reason: 'ceiling' }]);
	});
	it('asks for +inc after a hold that rang its bell, and caps at the ceiling', () => {
		const rang = counted(plank, one(2, hold(10, 10), hold(10, 10), hold(7, 10)));
		expect(rang.sets.map((x) => x.count)).toEqual([15, 15, 10]); // dropped early → what you held, floored at lo
		expect(rang.sets.map((x) => x.reason)).toEqual(['increase', 'increase', 'hold']);
		expect(rang.ceiling).toBe(false);
		const top = counted(plank, one(2, hold(20, 20), hold(20, 20), hold(20, 20)));
		expect(top.sets.map((x) => x.count)).toEqual([20, 20, 20]);
		expect(top.ceiling).toBe(true);
	});
	it('treats a hold logged before targets existed as having rung', () => {
		expect(counted(plank, one(2, hold(15))).sets[0].count).toBe(20);
	});
	it('reads a partial entry as not at the ceiling', () => {
		expect(atCeiling({ sets: [hold(20), hold(20), hold(20)] }, plank)).toBe(true);
		expect(atCeiling({ sets: [hold(20), hold(19), hold(20)] }, plank)).toBe(false);
		expect(atCeiling({ sets: [hold(20)] }, plank)).toBe(false);
		expect(atCeiling(null, plank)).toBe(false);
	});
	it('leaves a dose that does not progress exactly where it is', () => {
		expect(suggest([], stretch, NOW)).toEqual({ kind: 'count', sets: [{ count: 45, reason: 'start' }, { count: 45, reason: 'start' }], ceiling: false, daysSince: null });
		const s = counted(stretch, one(2, hold(60, 45), hold(60, 45)));
		expect(s.sets.map((x) => x.count)).toEqual([45, 45]);
		expect(s.ceiling).toBe(false);
		expect(Math.round(s.daysSince!)).toBe(2);
		expect(counted(run, one(2, { of: 'duration', minutes: 42 })).sets).toEqual([{ count: 30, reason: 'hold' }]);
	});
});

describe('suggest — a ladder: the variant is the progression', () => {
	it('starts on the first rung at the bottom of the range', () => {
		const s = counted(pushup, []);
		expect(s.variant).toEqual({ name: 'Incline push-up', rung: 0, promoted: false, top: false });
		expect(s.sets.map((x) => x.count)).toEqual([8, 8]);
	});
	it('carries the count until every set is at the top, then goes up a rung and starts over', () => {
		const held = counted(pushup, one(3, reps(12), reps(10)));
		expect(held.variant).toMatchObject({ rung: 0, promoted: false });
		expect(held.sets.map((x) => x.count)).toEqual([12, 10]);
		const up = counted(pushup, one(3, reps(15), reps(15)));
		expect(up.variant).toEqual({ name: 'Push-up', rung: 1, promoted: true, top: false });
		expect(up.sets).toEqual([{ count: 8, reason: 'increase' }, { count: 8, reason: 'increase' }]);
		expect(up.ceiling).toBe(false);
	});
	it('counts the rung from the stream, like a rack walk', () => {
		const h = hist([
			{ daysAgo: 2, sets: [reps(11), reps(9)] }, // on rung 2, carrying
			{ daysAgo: 6, sets: [reps(15), reps(15)] }, // earned rung 2
			{ daysAgo: 9, sets: [reps(12), reps(12)] },
			{ daysAgo: 13, sets: [reps(15), reps(15)] } // earned rung 1
		]);
		const s = counted(pushup, h);
		expect(s.variant).toEqual({ name: 'Decline push-up', rung: 2, promoted: false, top: true });
		expect(s.sets.map((x) => x.count)).toEqual([11, 9]);
	});
	it('runs out of rungs: the top of the last one is the ceiling', () => {
		const h = hist([
			{ daysAgo: 2, sets: [reps(15), reps(15)] },
			{ daysAgo: 6, sets: [reps(15), reps(15)] },
			{ daysAgo: 13, sets: [reps(15), reps(15)] }
		]);
		const s = counted(pushup, h);
		expect(s.variant).toEqual({ name: 'Decline push-up', rung: 2, promoted: false, top: true });
		expect(s.ceiling).toBe(true);
		expect(s.sets.map((x) => x.reason)).toEqual(['ceiling', 'ceiling']);
	});
	it('needs a full entry to earn a rung', () => {
		expect(counted(pushup, one(2, reps(15))).variant).toMatchObject({ rung: 0, promoted: false });
	});
});

describe('a set against its range', () => {
	it('lights the ledger pill when some set reached the top', () => {
		expect(anySetEarned([load(35, 12), load(35, 8)], goblet)).toBe(true);
		expect(anySetEarned([load(35, 11), load(35, 11)], goblet)).toBe(false);
		const stretch: Exercise = { name: 'Calf stretch', equip: 'Mat', tag: '', kind: 'hold', sets: 2, lo: 45, hi: 45, progress: { of: 'none' }, side: 'sets' };
		expect(anySetEarned([{ of: 'hold', seconds: 45, target: 45 }], stretch), 'a fixed hold has no top to reach').toBe(false);
	});
});

describe('the ± tiles are the rule’s own one-size step', () => {
	it('walks the rack, or the machine’s inc, never below one inc — a weighted set at 0 would read back as reps', () => {
		expect(bumpLoad(goblet, 35, 1)).toBe(40);
		expect(bumpLoad(goblet, 35, -1)).toBe(30);
		expect(bumpLoad(press, 45, 1)).toBe(50);
		expect(bumpLoad(press, 10, -1)).toBe(5);
		expect(bumpLoad(press, 5, -1)).toBe(5);
	});
	it('moves a hold by its inc inside the range, a count by one inside the bounds, a run by five minutes', () => {
		expect(bumpCount(plank, 10, 1)).toBe(15);
		expect(bumpCount(plank, 20, 1)).toBe(20); // the ceiling
		expect(bumpCount(plank, 10, -1)).toBe(10); // the floor
		expect(bumpCount(stretch, 45, 1)).toBe(45); // nowhere to go
		expect(bumpCount(copenhagen, 8, 1)).toBe(9);
		expect(bumpCount(goblet, 1, -1)).toBe(1);
		expect(bumpCount(goblet, 100, 1)).toBe(100);
		expect(bumpCount(run, 30, 1)).toBe(35);
		expect(bumpCount(run, 5, -1)).toBe(5);
	});
});

describe('nextSet — what the tiles show inside a session', () => {
	const s = suggest(one(3, load(35, 12), load(35, 9), load(35, 5)), goblet, NOW); // [40, 35, 35]
	it('follows the suggestion for THIS set when the last set followed it too', () => {
		expect(nextSet(s, goblet, [], 0)).toEqual({ weight: 40, count: 6 });
		expect(nextSet(s, goblet, [{ index: 1, measure: load(40, 6) }], 1)).toEqual({ weight: 35, count: 10 });
	});
	it('sticks with an override for the rest of the exercise', () => {
		const prior = [{ index: 1, measure: load(45, 5) }];
		expect(nextSet(s, goblet, prior, 1)).toEqual({ weight: 45, count: 5 });
	});
	it('takes a hold’s target from this session’s last TARGET, not the seconds held', () => {
		const h = suggest(one(2, hold(10, 10), hold(10, 10), hold(10, 10)), plank, NOW); // 15s next
		expect(nextSet(h, plank, [], 0)).toEqual({ weight: 0, count: 15 });
		expect(nextSet(h, plank, [{ index: 1, measure: hold(7, 15) }], 1)).toEqual({ weight: 0, count: 15 });
		expect(nextSet(h, plank, [{ index: 1, measure: hold(25, 25) }], 1)).toEqual({ weight: 0, count: 20 }); // capped
	});
	it('carries a count from the set before', () => {
		const c = suggest(one(2, reps(8), reps(8)), copenhagen, NOW);
		expect(nextSet(c, copenhagen, [{ index: 1, measure: reps(11) }], 1)).toEqual({ weight: 0, count: 11 });
	});
});

describe('a circuit’s level — earned by every round in full', () => {
	const squats: Exercise = { name: 'Squats', equip: '', tag: '', kind: 'reps', sets: 3, lo: 20, hi: 20, progress: { of: 'none' } };
	const vhold: Exercise = { name: 'V Hold', equip: '', tag: '', kind: 'hold', sets: 3, lo: 20, hi: 20, progress: { of: 'none' } };
	const rows: Exercise = { name: 'Body Rows', equip: '', tag: '', kind: 'reps', sets: 3, lo: 1, hi: 100, max: true, progress: { of: 'count' } };
	const at = (item: string, index: number, measure: Measure) => ({ item, index, measure });
	const full = (rounds: number) =>
		Array.from({ length: rounds }, (_, k) => [at('Squats', k + 1, reps(20)), at('V Hold', k + 1, hold(20, 20)), at('Body Rows', k + 1, reps(4))]).flat();

	it('is done when every exercise reached its count in every round', () => {
		expect(roundsDone([squats, vhold, rows], 3, full(3))).toBe(true);
		expect(roundsDone([squats, vhold, rows], 5, full(3))).toBe(false);
		expect(roundsDone([squats, vhold], 3, full(3).map((e) => (e.item === 'Squats' && e.index === 2 ? { ...e, measure: reps(18) } : e)))).toBe(false);
		expect(roundsDone([squats, vhold], 3, full(3).map((e) => (e.item === 'V Hold' && e.index === 3 ? { ...e, measure: hold(14, 20) } : e)))).toBe(false);
		expect(roundsDone([squats, vhold], 3, full(3).filter((e) => !(e.item === 'V Hold' && e.index === 3)))).toBe(false);
	});
	it('counts any rep as a max station’s', () => {
		expect(roundsDone([rows], 3, full(3).map((e) => (e.item === 'Body Rows' ? { ...e, measure: reps(1) } : e)))).toBe(true);
	});
	it('climbs one level when done in full, stays when not, and stops at the top', () => {
		const levels = [3, 5, 7];
		expect(nextRounds(levels, 3, true)).toBe(5);
		expect(nextRounds(levels, 3, false)).toBe(3);
		expect(nextRounds(levels, 5, true)).toBe(7);
		expect(nextRounds(levels, 7, true)).toBe(7);
		expect(nextRounds(levels, 4, true)).toBe(5);
		expect(levelIndex(levels, 2)).toBe(0);
		expect(levelIndex(levels, 9)).toBe(2);
	});
});

describe('bumpMiles — a distance is there or it is not', () => {
	it('begins at a ten-minute mile, moves by a tenth, and goes back to none', () => {
		expect(bumpMiles(undefined, 32, 1)).toBe(3.2);
		expect(bumpMiles(undefined, 32, -1)).toBeUndefined();
		expect(bumpMiles(3.2, 32, 1)).toBe(3.3);
		expect(bumpMiles(3.11, 32, -1)).toBe(3.01);
		expect(bumpMiles(0.1, 32, -1)).toBeUndefined();
		expect(bumpMiles(100, 600, 1)).toBe(100);
	});
});

describe('bumpHeld — seconds that were done, whatever the plan asked', () => {
	it('moves by the exercise’s own step, past its range, never under a second', () => {
		expect(bumpHeld(plank, plank.hi, 1)).toBe(plank.hi + 5);
		expect(bumpHeld(undefined, 3, -1)).toBe(1);
		expect(bumpHeld(undefined, 600, 1)).toBe(600);
	});
});
