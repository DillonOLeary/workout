import {
	FPS, GRID, cameraAt, clockOf, easeCubic, figureFrame, framingOf, hopFrame, planRoute, render, settledFrom, snapshot,
	type Angles, type Figure, type Framing, type Grid, type Hop, type Joints, type Mode, type Timeline
} from './rig';

type Act =
	| { type: 'ex'; ex: Figure; t0: number }
	| { type: 'tr'; hops: Hop[]; total: number; wx: number; t0: number; to: Figure; from: View };

/** where the camera looks from, and what it holds */
type View = { yaw: number; pitch: number; fr: Framing };
const viewOf = (f: Figure): View => ({ yaw: f.yaw, pitch: f.pitch, fr: framingOf(f) });
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** what a frame is doing, in words: the phase, where in it, the tempo or breath, and the segments of the move with the one under way filled */
export type Readout = { label: string; sub: string; notation: string; segs: { label: string; secs: string; flex: number; zero: boolean; u: number }[] };

/** one frame off the stage: the dots, the joints they came from (for the skeleton), and the words */
export type Shot = { grid: Grid; J: Joints; readout: Readout };

type Pose = { body: Angles; props: string[]; J: Joints };

const readoutOf = (ex: Figure, tl: Timeline): Readout => ({
	label: tl.label, sub: tl.sub,
	notation: ex.kind === 'rep' ? `tempo ${ex.tempo!.join('·')}` : ex.kind === 'idle' ? 'breath 1.8 / 2.7 s' : `breath ${ex.breath!.join(' / ')} s`,
	segs: tl.segs.map((s, i) => ({ label: s[0], secs: `${s[1]}s`, flex: Math.max(s[1], 0.45), zero: !s[1], u: i === tl.seg ? tl.u : 0 }))
});

/**
 * One figure on a clock (seconds, the caller's): it shows a figure, walks the route to the next one, replays, and honours
 * reduced motion — no reps, no walking, a cut between figures. Once a figure only breathes it repeats exactly, so the stage
 * renders that loop once and replays it: a settled figure costs nothing to draw. Framework-free — the Slot and the figure lab share it.
 */
export class Stage {
	reduced: boolean;
	private act: Act;
	private wx = 0;
	private cur: Pose | null = null;
	private view: View;
	private paced = false;
	private camX: number | null = null;
	private lastT: number | null = null;
	/** the settled loop, by frame of the period, for the act and the grid size it was drawn at */
	private loop = new Map<number, { grid: Grid; pose: Pose }>();
	private loopN = 0;

	constructor(fig: Figure, reduced: boolean, now: number) {
		this.reduced = reduced;
		this.act = { type: 'ex', ex: fig, t0: now };
		this.view = viewOf(fig);
	}

	/** the figure on stage, or the one it is walking to */
	get figure(): Figure {
		return this.act.type === 'ex' ? this.act.ex : this.act.to;
	}

	/** frames of the settled loop held — what the tests read */
	get cached(): number {
		return this.loop.size;
	}

	private get mode(): Mode {
		return this.reduced ? 'still' : this.paced ? 'pace' : 'ambient';
	}

	private start(act: Act) {
		this.act = act;
		this.loop.clear();
	}

	/** go to a figure: the same one replays; another is walked to, or cut to under reduced motion */
	show(to: Figure, now: number) {
		const a = this.act;
		if (a.type === 'ex' && a.ex === to) return this.replay(now);
		if (this.reduced || !this.cur) {
			this.wx = 0;
			return this.start({ type: 'ex', ex: to, t0: now });
		}
		const fromBase = a.type === 'ex' ? a.ex.base : a.to.base;
		const p = planRoute(snapshot(this.cur.body, this.cur.J, this.cur.props), fromBase, to, this.mode);
		this.start({ type: 'tr', hops: p.hops, total: p.total, wx: p.wx, t0: now, to, from: this.view });
	}

	/** the demo again, from the top */
	replay(now: number) {
		if (this.act.type === 'ex') this.start({ ...this.act, t0: now });
	}

	/** a clock runs on this figure, or stopped: it keeps going at tempo, or finishes the rep it is in and settles */
	setPace(on: boolean, now: number) {
		if (on === this.paced) return;
		const a = this.act;
		if (a.type === 'ex' && !this.reduced) {
			const ex = a.ex, tau = now - a.t0;
			if (on && clockOf(ex, 'ambient', tau).settled) this.start({ ...a, t0: now });
			else if (!on && ex.kind === 'rep') {
				// a multiple of the reps (two, so a mirrored one stays on its side) comes off the clock, and nothing jumps
				const T = ex.loco ? ex.loco.period : 2 * ex.tempo!.reduce((x, y) => x + y, 0), whole = Math.floor(tau / T) - (ex.loco ? 1 : 0);
				this.start({ ...a, t0: a.t0 + Math.max(0, whole) * T });
			} else this.loop.clear();
		}
		this.paced = on;
	}

	/** the phone asked for reduced motion, or stopped asking — the figure starts over in the new mode */
	setReduced(on: boolean, now: number) {
		this.reduced = on;
		this.replay(now);
	}

	/** the figure at clock time t, sampled into an N × N grid */
	frame(t: number, N = GRID): Shot {
		const a = this.act;
		let grid: Grid, pose: Pose, readout: Readout, camTarget: number, view: View;
		if (a.type === 'tr') {
			const el = t - a.t0;
			if (el >= a.total) {
				this.wx = a.wx;
				this.start({ type: 'ex', ex: a.to, t0: a.t0 + a.total });
				return this.frame(t, N);
			}
			let acc = 0, h = 0;
			while (h < a.hops.length - 1 && el >= acc + a.hops[h].dur) acc += a.hops[h++].dur;
			const hop = a.hops[h], u = Math.min(1, (el - acc) / hop.dur), f = hopFrame(hop, u);
			const k = easeCubic(el / a.total);
			const v0 = a.from, v1 = viewOf(a.to);
			view = {
				yaw: mix(v0.yaw, v1.yaw, k), pitch: mix(v0.pitch, v1.pitch, k),
				fr: { span: mix(v0.fr.span, v1.fr.span, k), y: mix(v0.fr.y, v1.fr.y, k), slide: mix(v0.fr.slide, v1.fr.slide, k) }
			};
			camTarget = (f.scene.box.lo[0] + f.scene.box.hi[0]) / 2;
			pose = { body: f.body, props: f.props, J: f.scene.J };
			grid = this.shoot(f.scene, view, camTarget, t, N, null);
			readout = {
				label: 'Moving', sub: `→ ${a.to.name}`, notation: `route · ${a.hops.length} ${a.hops.length > 1 ? 'hops' : 'hop'}`,
				segs: a.hops.map((hp, i) => ({ label: hp.B.name, secs: `${hp.dur.toFixed(1)}s`, flex: hp.dur, zero: false, u: i === h ? u : i < h ? 1 : 0 }))
			};
		} else {
			const ex = a.ex, tau = t - a.t0, from = settledFrom(ex, this.mode);
			view = viewOf(ex);
			camTarget = this.wx;
			readout = readoutOf(ex, clockOf(ex, this.mode, tau));
			// settled — the head's lag sample past the last rep too — and the camera at rest: the loop repeats exactly
			// — and so does a paced move, over two reps, since nothing in it sways
			const reps = this.mode === 'pace' && ex.kind === 'rep' && !ex.loco ? 2 * ex.tempo!.reduce((x, y) => x + y, 0) : 0;
			const looping = (reps ? Number.isInteger(reps * FPS) && tau >= 0.2 : from !== null && tau >= from + 0.2) && this.camX === camTarget;
			const n = Math.round((reps || ex.loop.period) * FPS), slot = ((Math.round((reps ? tau : t) * FPS) % n) + n) % n;
			if (this.loopN !== N) this.loop.clear();
			const hit = looping ? this.loop.get(slot) : undefined;
			if (hit) {
				({ grid, pose } = hit);
				this.lastT = t;
			} else {
				const f = figureFrame(ex, this.mode, tau, t, this.wx);
				pose = { body: f.body, props: f.props, J: f.scene.J };
				grid = this.shoot(f.scene, view, camTarget, t, N, f.ground ?? null);
				if (looping) {
					this.loop.set(slot, { grid, pose });
					this.loopN = N;
				}
			}
		}
		this.view = view;
		this.cur = pose;
		return { grid, J: pose.J, readout };
	}

	/** move the camera toward its target and sample the scene */
	private shoot(scene: Parameters<typeof render>[0], v: View, target: number, t: number, N: number, ground: Parameters<typeof render>[3]): Grid {
		// the camera follows a walking figure with a 0.45 s lag, and lands exactly once within a millimetre; under reduced motion it never travels
		const dtc = this.lastT == null ? 1 : Math.min(1, Math.max(0, t - this.lastT));
		this.lastT = t;
		const x = this.camX == null || this.reduced ? target : this.camX + (target - this.camX) * (1 - Math.exp(-dtc / 0.45));
		this.camX = Math.abs(x - target) < 1e-3 ? target : x;
		return render(scene, cameraAt(v.yaw, v.pitch, v.fr, this.camX), N, ground);
	}
}
