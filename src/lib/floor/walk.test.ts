import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LedgerEvent } from '$lib/domain/events';
import { DEFAULT_PROGRAMMES } from '$lib/domain/plans';
import { planFor, projectSessions } from '$lib/domain/projections';

vi.mock('$app/forms', () => ({ deserialize: (text: string) => JSON.parse(text) }));
const { Walk } = await import('./walk.svelte');

const at = new Date(Date.now() - 60_000).toISOString();
/** a walk of one routine, begun a minute ago, with a server that takes everything */
function begin(routine: string, discipline: 'lift' | 'run', startAt?: number) {
	const events: LedgerEvent[] = [{ type: 'SessionStarted', data: { session: 's1', plan: DEFAULT_PROGRAMMES[0].id, at, mode: 'live', discipline, routine } }];
	const steps: number[] = [];
	const walk = new Walk({ session: projectSessions(events)[0], plan: planFor(events, DEFAULT_PROGRAMMES[0]), events: () => events, startAt, onstep: (i) => steps.push(i) });
	return { walk, steps };
}
const firstSet = (walk: InstanceType<typeof Walk>) => walk.steps.findIndex((s) => s.kind === 'set');

beforeEach(() => {
	vi.stubGlobal('fetch', async () => ({ text: async () => JSON.stringify({ type: 'success' }) }));
});

describe('Walk — a session on the floor', () => {
	it('begins at the next open step, or where the URL kept it', () => {
		expect(begin('A', 'lift').walk.stepI).toBe(0);
		expect(begin('A', 'lift', 4).walk.stepI).toBe(4);
		for (const astray of [-1, 999, NaN, 1.5]) expect(begin('A', 'lift', astray).walk.stepI).toBe(0);
	});
	it('logs what the dials say and moves to the next set of the exercise', () => {
		const { walk, steps } = begin('A', 'lift');
		const i = firstSet(walk);
		walk.goTo(i, true);
		walk.bumpReps(1);
		const [weight, reps] = [walk.weight, walk.reps];
		walk.logDialled();
		expect(walk.entries.map((e) => [e.index, e.measure])).toEqual([[1, { of: 'load', load: weight, reps }]]);
		expect(walk.stepI).toBe(i + 1);
		expect(walk.resting).toBe(true);
		expect(steps).toEqual([i, i + 1]);
	});
	it('fixes a logged set in place and goes back to the one on screen', () => {
		const { walk } = begin('A', 'lift');
		walk.goTo(firstSet(walk), true);
		const key = walk.st!.key;
		walk.logDialled();
		const next = walk.stepI;
		walk.fix(key);
		walk.bumpWeight(1);
		const heavier = walk.weight;
		walk.saveFix();
		expect(walk.entries).toHaveLength(1);
		expect(walk.entries[0].measure).toMatchObject({ load: heavier });
		expect([walk.editing, walk.stepI]).toEqual([null, next]);
	});
	it('skips what is left of an exercise, writes nothing for it, and takes it back', () => {
		const { walk } = begin('A', 'lift');
		const i = firstSet(walk);
		walk.goTo(i, true);
		walk.logDialled();
		walk.skipFrom(i + 1);
		expect(walk.stepSkipped).toBe(true);
		expect(walk.entries).toHaveLength(1);
		walk.unskipFrom(i + 1);
		expect(walk.stepSkipped).toBe(false);
	});
	it('logs a run by its clock, then takes its distance as a fix', () => {
		const { walk } = begin('run', 'run');
		walk.goTo(walk.steps.findIndex((s) => s.kind === 'run'), true);
		expect(walk.running).toBe(true);
		walk.logDialled();
		expect(walk.running).toBe(false);
		walk.fix(walk.st!.key);
		walk.bumpReps(1);
		walk.bumpMiles(1);
		walk.saveFix();
		expect(walk.entries[0].measure).toEqual({ of: 'duration', minutes: 2, miles: 0.2 });
	});
});
