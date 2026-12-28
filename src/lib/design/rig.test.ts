import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SHIPPED_PLANS } from '$lib/domain/plans';
import { planExercises } from '$lib/domain/plan';
import { FIGURES, FPS, GRID, GROUPS, STAND, cameraFor, dotAt, figureFor, figureFrame, keyGrid, planRoute, render, settledFrom, snapshot, timeline } from './rig';
import { Stage } from './stage';

const fig = (name: string) => figureFor(name)!;
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const routeOf = (from: string, to: string) => {
	const a = fig(from), f = figureFrame(a, 'ambient', 0, 0, 0);
	return planRoute(snapshot(f.body, f.scene.J, f.props), a.base, fig(to), 'ambient');
};

describe('the rig', () => {
	it('every exercise and every named warm-up or cooldown line of every shipped plan has a figure — the run included', () => {
		for (const plan of SHIPPED_PLANS) {
			for (const ex of planExercises(plan)) expect(figureFor(ex.name), ex.name).not.toBeNull();
			const lines = [...(plan.warmup ?? []), ...(plan.cooldown ?? []), ...Object.values(plan.routineInfo).flatMap((r) => [...(r.warmup ?? []), ...(r.cooldown ?? [])])];
			for (const it of lines) if (typeof it !== 'string') expect(figureFor(it.name), it.name).not.toBeNull();
		}
		expect(figureFor('Nothing here')).toBeNull();
		expect(fig(STAND).kind).toBe('idle');
	});

	it('the library: every figure once, in one group, its name and aliases its own; a rep has four tempo beats, a hold a breath', () => {
		expect(new Set(FIGURES.map((f) => f.id)).size).toBe(FIGURES.length);
		expect(GROUPS.flatMap(([, ids]) => ids).sort()).toEqual(FIGURES.map((f) => f.id).sort());
		const names = FIGURES.flatMap((f) => [f.name, ...(f.aliases ?? [])]);
		expect(new Set(names).size).toBe(names.length);
		for (const f of FIGURES) {
			if (f.kind === 'rep') expect([f.tempo?.length, f.labels?.length], f.id).toEqual([4, 4]);
			if (f.kind === 'hold' || f.kind === 'stretch') expect(f.breath && f.hold, f.id).toBeTruthy();
		}
	});

	it('bones keep their length whatever the pose — the knee and the elbow are solved, never stretched', () => {
		for (const f of FIGURES) for (const tau of [0, 0.7, 1.9, 3.3]) {
			const J = figureFrame(f, 'ambient', tau, tau, 0).scene.J;
			for (let i = 0; i < 2; i++) {
				expect(dist(J.legs[i].hip, J.legs[i].knee), f.id).toBeCloseTo(0.44, 3);
				expect(dist(J.legs[i].knee, J.legs[i].ank), f.id).toBeCloseTo(0.43, 3);
				expect(dist(J.sh[i], J.arms[i].E), f.id).toBeCloseTo(0.29, 3);
				expect(dist(J.arms[i].E, J.arms[i].W), f.id).toBeCloseTo(0.27, 3);
			}
		}
	});

	it('contacts hold: a foot down for the whole rep stays where it was planted, a planted hand never moves', () => {
		const toes = [0.5, 1.5, 2.5, 3.5].map((t) => figureFrame(fig('Goblet Squat'), 'ambient', t, t, 0).scene.J.legs[1].toe);
		for (const t of toes) expect(dist(t, toes[0])).toBeLessThan(0.002);
		const hands = [0, 1, 2].map((t) => figureFrame(fig('Push-up'), 'ambient', t, t, 0).scene.J.arms[0].T);
		for (const h of hands) expect(h).toEqual(hands[0]);
	});

	it('every figure stands on its floor: the key pose casts a contact shadow', () => {
		for (const f of FIGURES) {
			const g = keyGrid(f);
			expect(g.N).toBe(GRID);
			let shadow = 0, body = 0;
			for (let i = 0; i < g.kind.length; i++) {
				if (g.kind[i] === 1) shadow = Math.max(shadow, g.val[i]);
				if (g.kind[i] === 2) body++;
			}
			expect(shadow, f.id).toBeGreaterThan(0.5);
			expect(body, f.id).toBeGreaterThan(60);
		}
	});

	it('nothing goes through the floor, and what a pose stands or leans on is really there', () => {
		const low = (l: { heel: number[]; toe: number[]; knee: number[] }) => Math.min(l.heel[1] - 0.042, l.toe[1] - 0.028);
		for (const f of FIGURES) {
			const end = f.tempo ? 2 * f.tempo.reduce((a, b) => a + b, 0) : 30;
			for (let t = 0; t <= end; t += end / 24) {
				const J = figureFrame(f, 'ambient', t, t, 0).scene.J;
				for (const a of J.arms) expect(Math.min(a.E[1], a.W[1]), `${f.id} arm at ${t}`).toBeGreaterThan(0.028);
				for (const l of J.legs) expect(low(l), `${f.id} foot at ${t}`).toBeGreaterThan(-0.03);
			}
		}
		// [figure, the joint that stays down, how high it may ride at any point of the move]
		const at = (name: string, t: number) => figureFrame(fig(name), 'ambient', t, t, 0).scene.J;
		for (const t of [0, 1, 2, 4, 9, 30]) {
			for (const n of ['Calf stretch', 'Bent-knee calf stretch']) for (const l of at(n, t).legs) expect(l.heel[1] - 0.042, `${n} heel`).toBeLessThan(0.02);
			for (const n of ['Warrior II', 'Split Squat']) for (const l of at(n, t).legs) expect(low(l), `${n} foot`).toBeLessThan(0.02);
			for (const n of ['Hip flexor stretch', 'Low Lunge']) expect(at(n, t).legs[0].knee[1], `${n} back knee`).toBeLessThan(0.09);
		}
	});

	it('a human could do it: every joint stays inside its measured range through the whole move', () => {
		type V = number[];
		const sub = (a: V, b: V) => a.map((x, i) => x - b[i]), dot = (a: V, b: V) => a.reduce((s, x, i) => s + x * b[i], 0);
		const deg = (a: V, b: V) => (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b)))) * 180) / Math.PI;
		const over: string[] = [];
		for (const f of FIGURES) {
			const end = f.loco ? 3 : f.tempo ? 2 * f.tempo.reduce((a, b) => a + b, 0) : 40;
			for (let k = 0; k <= 24; k++) {
				const t = (end * k) / 24, { body, scene: { J } } = figureFrame(f, 'ambient', t, t, 0);
				const most = (what: string, v: number, max: number) => { if (v > max) over.push(`${f.id} ${what} ${v.toFixed(0)}° > ${max.toFixed(0)}° at ${t.toFixed(1)} s`); };
				J.legs.forEach((l, i) => {
					const w = sub(l.knee, l.hip), thigh = [0, 1, 2].map((c) => J.Rp[c] * w[0] + J.Rp[c + 3] * w[1] + J.Rp[c + 6] * w[2]);
					const hip = deg(thigh, [0, -1, 0]), out = (Math.asin(Math.max(-1, Math.min(1, (thigh[2] * (i ? 1 : -1)) / 0.44))) * 180) / Math.PI;
					const knee = deg(w, sub(l.ank, l.knee)), ankle = 90 - deg(sub(l.knee, l.ank), sub(l.toe, l.heel));
					// the hamstring crosses both joints: a straight knee stops the hip near 95°, a bent one lets it close to 135–145°
					if (thigh[0] >= 0 || out > 25) most('hip flexion', hip, Math.min(out > 18 ? 145 : 135, 95 + knee * 0.75) + 8);
					else most('hip extension', hip - Math.max(0, out) / 2, 28);
					most('hip abduction', out, hip > 45 ? 64 : 52);
					most('knee flexion', knee, 158);
					// the calf crosses both too: a bent knee frees the ankle
					most('dorsiflexion', ankle, knee > 25 ? 48 : 34);
					most('plantarflexion', -ankle, 92);
				});
				J.arms.forEach((a, i) => most('elbow flexion', deg(sub(a.E, J.sh[i]), sub(a.W, a.E)), 152));
				most('spine flexion', body.spine + body.chest, 72);
				most('spine extension', -body.spine - body.chest, 45);
				most('spine rotation', Math.abs(body.twist ?? 0), 46);
			}
		}
		expect(over).toEqual([]);
	});

	it('a pose does what its note says: feet, depth, elbows, straight arms', () => {
		const at = (name: string, t: number) => figureFrame(fig(name), 'ambient', t, t, 0).scene.J;
		for (const [name, t] of [['Deep Squat Hold', 40], ['Deep Squat Twist', 3], ['Deep Goblet Squat', 3.5]] as const) for (const l of at(name, t).legs) {
			expect(Math.abs(l.ank[2]), `${name}: feet a little wider than the hips`).toBeGreaterThan(0.17);
			expect(l.knee[1] - l.hip[1], `${name}: hips well below the knees`).toBeGreaterThan(0.1);
			expect(l.heel[1] - 0.042, `${name}: heels down`).toBeLessThan(0.02);
		}
		const hold = at('Deep Squat Hold', 40);
		hold.arms.forEach((a, i) => {
			expect(dist(a.E, hold.legs[i].knee), 'elbow against the knee').toBeLessThan(0.13);
			expect(Math.abs(a.E[2]), 'from the inside').toBeLessThan(Math.abs(hold.legs[i].knee[2]));
		});
		// shoulder to wrist against the 0.56 m of a straight arm
		for (const name of ['Chair Pose', 'Low Lunge', 'Downward Dog']) at(name, 40).arms.forEach((a, i) => expect(dist(at(name, 40).sh[i], a.W), `${name}: arms long`).toBeGreaterThan(0.54));
	});

	it('sitting stays sitting: the hips do not leave the floor while the knees change sides', () => {
		for (let t = 0; t <= 5; t += 0.2) expect(figureFrame(fig('90/90 Switches'), 'ambient', t, t, 0).scene.J.legs[0].hip[1]).toBeLessThan(0.17);
	});

	it('the framing holds the whole move: no dot of the body on the edge of the grid', () => {
		for (const f of FIGURES) {
			const g = keyGrid(f), edge = (i: number, j: number) => g.kind[j * g.N + i] === 2;
			for (let k = 0; k < g.N; k++) expect(edge(k, 0) || edge(k, g.N - 1) || edge(0, k) || edge(g.N - 1, k), f.id).toBe(false);
		}
	});

	it('time: two demo reps at tempo then the start pose, breathing; a hold settles into its pose; reduced motion is the key pose', () => {
		const g = fig('Goblet Squat'), T = g.tempo!.reduce((a, b) => a + b, 0);
		expect(timeline(g, 'ambient', 0.1)).toMatchObject({ seg: 0, label: 'Lower', sub: 'rep 1 of 2' });
		expect(timeline(g, 'ambient', 3.5)).toMatchObject({ d: 1, label: 'Pause' });
		expect(timeline(g, 'ambient', T + 0.1).sub).toBe('rep 2 of 2');
		expect(timeline(g, 'ambient', 2 * T + 0.1)).toMatchObject({ d: 0, label: 'Ready', settled: true });
		expect(timeline(g, 'still', 1)).toMatchObject({ d: 1, label: 'Still' });
		const plank = fig('Long-Lever Plank');
		expect(timeline(plank, 'ambient', 0).d).toBe(0);
		expect(timeline(plank, 'ambient', 1.2).d).toBe(1);
		const pigeon = fig('Pigeon');
		expect(timeline(pigeon, 'ambient', 0).d).toBeCloseTo(0.3);
		expect(timeline(pigeon, 'ambient', 30).d).toBe(1);
	});

	it('a route walks the waypoints and never takes much more than five seconds', () => {
		const names = (a: string, b: string) => routeOf(a, b).hops.map((h) => h.B.name);
		expect(names('Goblet Squat', 'Savasana')).toEqual(['Half-kneel', 'Sit back', 'Sit', 'Lie back', 'Savasana']);
		expect(names('Goblet Squat', 'Push-up')).toEqual(['Half-kneel', 'Sit back', 'All fours', 'Push-up']);
		expect(names('Goblet Squat', 'Chest Press')).toEqual(['Chest Press']);
		expect(names('Goblet Squat', 'Warrior II')).toEqual(['Warrior II']);
		for (const f of FIGURES) expect(routeOf('Savasana', f.name).total, f.id).toBeLessThanOrEqual(5.5 + 1e-9);
	});

	it('the stage: a new figure is walked to and then played; reduced motion cuts; a tap replays', () => {
		const at = (s: Stage, t: number) => s.frame(t, 21).readout;
		const s = new Stage(fig('Goblet Squat'), false, 0);
		at(s, 0);
		s.show(fig('Low Lunge'), 1);
		expect(at(s, 1.5)).toMatchObject({ label: 'Moving', sub: '→ Low Lunge' });
		expect(s.figure).toBe(fig('Low Lunge'));
		expect(at(s, 10).label).not.toBe('Moving');
		const still = new Stage(fig('Goblet Squat'), true, 0);
		at(still, 0);
		still.show(fig('Savasana'), 1);
		expect(at(still, 1.1)).toMatchObject({ label: 'Inhale', sub: 'reduced motion' });
		const r = new Stage(fig('Goblet Squat'), false, 0);
		expect(at(r, 20).label).toBe('Ready');
		r.replay(20);
		expect(at(r, 20.1).label).toBe('Lower');
	});

	it('while a clock runs the figure keeps going, and stopping lets it finish the rep without a jump', () => {
		const f = fig('90/90 Switches'), T = f.tempo!.reduce((a, b) => a + b, 0);
		const s = new Stage(f, false, 0);
		s.frame(0, 21);
		s.setPace(true, 0);
		expect(s.frame(7 * T + 0.5, 21).readout).toMatchObject({ label: 'Knees over', sub: 'rep 8' });
		const stop = 7 * T + 1, before = s.frame(stop, 21).J.legs[0].knee;
		s.setPace(false, stop);
		expect(dist(s.frame(stop, 21).J.legs[0].knee, before)).toBeLessThan(0.05);
		expect(s.frame(stop + 2 * T, 21).readout.label).toBe('Ready');
	});

	it('a settled figure repeats exactly: one loop later every dot is where it was', () => {
		const drawn = (g: ReturnType<typeof render>) => Array.from({ length: GRID * GRID }, (_, k) => dotAt(g, k % GRID, Math.floor(k / GRID), 'halftone').rad.toFixed(4)).join();
		for (const f of FIGURES) for (const mode of ['ambient', 'still'] as const) {
			const at = (step: number) => { const t = step / FPS, fr = figureFrame(f, mode, t, t, 0); return drawn(render(fr.scene, cameraFor(f), GRID, fr.ground)); };
			const s = Math.ceil((settledFrom(f, mode)! + 0.2) * FPS) + 7, n = Math.round(f.loop.period * FPS);
			expect(n, f.id).toBe(f.loop.period * FPS);
			expect(at(s + n), `${f.id} ${mode}`).toBe(at(s));
		}
	}, 30_000);

	it('the stage draws a settled loop once and replays it', () => {
		const s = new Stage(fig('Goblet Squat'), false, 0), n = fig('Goblet Squat').loop.period * FPS;
		const from = Math.ceil((settledFrom(fig('Goblet Squat'), 'ambient')! + 0.2) * FPS) + 1;
		for (let k = 0; k < from; k += 6) s.frame(k / FPS, 21);
		const first = s.frame(from / FPS, 21).grid;
		for (let k = from + 1; k < from + n; k++) s.frame(k / FPS, 21);
		expect(s.cached).toBe(n);
		expect(s.frame((from + n) / FPS, 21).grid).toBe(first);
		s.replay(100);
		expect(s.cached).toBe(0);
	});

	it('the reviewed snapshot is what the rig draws', () => {
		const bake = fileURLToPath(new URL('../../../tools/glyphs/bake.mjs', import.meta.url));
		expect(() => execFileSync(process.execPath, [bake, '--check'], { stdio: 'pipe' })).not.toThrow();
	});
});

