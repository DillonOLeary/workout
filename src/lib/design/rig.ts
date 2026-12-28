// Rig v2 — the dot athlete as a 3D figure. A fixed-length skeleton posed by joint ROTATION (FK spine and legs), arms
// solved by 2-bone IK to targets (the bell at the chest, hands planted). The body is muscle over that bone, smooth-blended
// part by part, ray-marched and lit, then sampled into the dot grid; the ground re-solves every frame, so contacts never float.
// From the Claude Design project's Figure Lab (rig2.js), typed. Framework-free: figureFor(name) → a figure;
// figureFrame(...) → a scene; render(...) → a dot grid; draw(...) → a canvas. No imports, so Node runs it as-is (tools/glyphs).

/** dots across and down */
export const GRID = 64;
/** frames a second — animators' "on twos" */
export const FPS = 12;
/** the figure Today and the Done screen show; a rest */
export const STAND = 'Stand';

type V3 = number[];
type M3 = number[];
/** ambient: two demo reps at tempo, then the start pose, breathing · still: the key pose and a breath (reduced motion) · pace: keeps going at tempo */
export type Mode = 'ambient' | 'still' | 'pace';
/** where a hand goes: hanging from the shoulder, riding the ribcage or the pelvis, planted on the floor, or at a world point; z is outward-positive */
export type Hand = { s: 'hang' | 'chest' | 'pelvis' | 'plant' | 'world'; p: V3; pole?: V3 | null; hd?: V3 | null; via?: 'side' };
/** which part of the body stays where it is when a pose changes */
export type Anchor = 'feet' | 'toes' | 'knees' | 'pelvis' | 'shoulders' | 'footR' | 'footL' | 'kneeL' | 'kneeR';
/** the joint angles, degrees: one leg is [flex, abduct, twist] */
export type Angles = {
	yaw: number; roll: number; lift: number; pelvis: number; spine: number; twist?: number; chest: number; neck: number; head: number;
	hip: number[][]; knee: number[]; foot: number[]; ground?: 'torso'; groundT?: number;
};
/** a key pose: angles, hands, what it is anchored by, what it holds */
export type Key = Angles & { hand: Hand[]; handM?: Hand[]; anchor: Anchor; props: string[] };
type KeyIn = Partial<Key>;
/** the shapes every pose is entered from and left to */
export type Waypoint = 'stand' | 'kneel' | 'heels' | 'floor' | 'sit' | 'back' | 'prone' | 'bench' | 'benchback' | 'benchprone';
type Lock = { T: V3; h: V3; abs?: boolean } | null;
type Gait = { px: number; py: number; legs: { ank: V3; pitch: number; pole?: V3 }[]; h: V3 };
/** how a solve is placed: by an anchor at ax (or a fixed shift sx), offset dx, with feet locked or walking */
type Ctx = { anchor?: Anchor; ax?: number; sx?: number; dx?: number; lock?: Lock[] | null; lockM?: Lock[]; lockW?: number[]; gait?: Gait };
type PathKey = [number, number, number, number, number, ('TD' | 'LO')?];
type Knot = { ph: number; v: number[]; fl: string; stv?: number[]; tan: number[] };
type PathDef = { keys: PathKey[]; off?: number; pole?: V3; K?: Knot[]; fmax?: number };
type Loco = {
	speed?: number; period: number; duty?: number; lift?: number; kneeFwd?: number; bob?: number; lean?: number; arm?: 'hang' | 'run' | 'T'; armAmp?: number;
	width?: number; cycles: number; hipH?: number; run?: boolean; toes?: boolean; absZ?: boolean; cross?: boolean; yawAmp?: number;
	yawFrom?: number; yawK?: number; yawMax?: number; paths?: PathDef[]; dir?: V3; sub?: number;
};
type FigureDef = {
	id: string; name: string; aliases?: string[]; kind: 'rep' | 'hold' | 'stretch' | 'idle'; cue: string;
	k0: KeyIn; k1?: KeyIn; base?: Waypoint; yaw?: number; pitch?: number; props?: string[];
	tempo?: number[]; labels?: string[]; ecc?: boolean; hold?: number; breath?: number[];
	plantRef?: number; swing?: { leg: number | 'both'; knee: number; hip: number }; lock?: boolean[]; alt?: boolean; free?: number[]; gait?: number[]; loco?: Loco;
};
/** one figure of the library, ready to pose: both keys filled, centred, planted hands pinned, feet locked */
export type Figure = Omit<FigureDef, 'k0' | 'k1' | 'props' | 'base' | 'yaw' | 'pitch'> & {
	k0: Key; k1: Key; ctx: Ctx; props: string[]; base: Waypoint; yaw: number; pitch: number; group: string;
	/** once it only breathes, the figure repeats every `period` seconds: whole breaths, with the sway's two sines (rad/s) tuned to fit */
	loop: { period: number; w: number[] };
};
type Leg = { hip: V3; knee: V3; ank: V3; Rk: M3; heel: V3; toe: V3 };
type Arm = { E: V3; W: V3; H: V3; T: V3; pole: V3; hd: V3 };
/** every joint in world space, and the frames that carry them */
export type Joints = {
	Ry: M3; Rp: M3; Rs: M3; Rc: M3; Rn: M3; Rh: M3;
	pelvis: V3; spine: V3; chest: V3; neck: V3; head: V3; sh: V3[]; legs: Leg[]; arms: Arm[]; shift: V3; benchAt: number[];
};
type Prim =
	| { t: 0; a: V3; b: V3; ra: number; rb: number; k: number }
	| { t: 1; c: V3; R: M3; r: V3; k: number }
	| { t: 2; c: V3; h: V3; k: number };
/** a part of the body, a prop (1) or furniture (2): its volumes melt into each other by their own k, and the parts only touch */
type Part = { n: string; g: number; L: Prim[] };
type CPart = { g: number; x: number; y: number; z: number; r: number; P: CPrim[] };
/** a compiled volume, with the sphere (sx, sy, sz, sr) outside which it changes nothing */
type CPrim = { sx: number; sy: number; sz: number; sr: number } & (
	| { t: 0; k: number; ax: number; ay: number; az: number; bx: number; by: number; bz: number; inv: number; ra: number; dr: number }
	| { t: 1; k: number; cx: number; cy: number; cz: number; R: M3; i0: number; i1: number; i2: number; j0: number; j1: number; j2: number }
	| { t: 2; k: number; cx: number; cy: number; cz: number; hx: number; hy: number; hz: number }
);
/** what render reads: the compiled volumes, their bounds, the joints */
export type Scene = { P: CPart[]; box: { lo: V3; hi: V3 }; J: Joints };
/** where the figure is in time: depth 0..1 into the move, the breath, and the words the lab shows */
export type Timeline = {
	d: number; b: number; amp: number; sway?: number; segs: [string, number][]; seg: number; u: number; rep: number; label: string; sub: string; settled?: boolean;
};
type LocoTimeline = Timeline & { ph: number; r: number; I: number; still?: boolean };
/** the floor scrolling under a walk or a run: its offset, and whether gravel shows */
export type Ground = { o: V3; gravel: boolean };
/** one frame of a figure */
export type Frame = { tl: Timeline; body: Angles; props: string[]; lock: Lock[] | null; scene: Scene; ground?: Ground };
/** where the camera looks from */
export type Camera = { yaw: number; pitch: number; center: V3; span: number };
/** how a figure sits in the grid: metres across, the height at the middle, and how far the view slides sideways to centre it */
export type Framing = { span: number; y: number; slide: number };
/** a sampled grid: kind per dot (0 paper · 1 floor, val = contact shadow · 2 body · 3 prop or furniture · 4 gravel) and its ink 0..1 */
export type Grid = { N: number; kind: Uint8Array; val: Float32Array; proj: (p: V3) => number[] };
/** the colours draw paints with; a missing grid colour leaves paper bare */
export type Inks = { ink: string; grid: string | null; floor: string; gravel?: string };
type Node = { body: Angles; hand: Hand[]; ctx: Ctx; props: string[]; name: string; lock?: Lock[] | null };
/** one leg of a transition, pinned to a contact both ends share */
export type Hop = {
	A: Node; B: Node; cA: Ctx; cB: Ctx; lift: number[]; bench: number[] | null; dur: number; pin: string;
	first?: boolean; last?: boolean; lockA?: Lock[] | null; lockB?: Lock[] | null;
};

const D = Math.PI / 180;
const rx = (a: number): M3 => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const ry = (a: number): M3 => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rz = (a: number): M3 => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const mm = (A: M3, B: M3): M3 => { const r = new Array<number>(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return r; };
const mv = (A: M3, p: V3): V3 => [A[0] * p[0] + A[1] * p[1] + A[2] * p[2], A[3] * p[0] + A[4] * p[1] + A[5] * p[2], A[6] * p[0] + A[7] * p[1] + A[8] * p[2]];
const tr = (M: M3): M3 => [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dt = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpV = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const wrap = (d: number) => ((d + 540) % 360) - 180;

function dph(a: number, b: number) { return (((b - a) % 1) + 1) % 1 || 1; }
function prepPath(keys: PathKey[]): Knot[] {
	const K: Knot[] = keys.map((k) => ({ ph: k[0], v: [k[1], k[2], k[3], k[4]], fl: k[5] || '', tan: [] })).sort((a, b) => a.ph - b.ph), n = K.length;
	const nx = (i: number) => K[(i + 1) % n], pv = (i: number) => K[(i - 1 + n) % n];
	K.forEach((k, i) => { if (k.fl === 'TD') { const e = nx(i); k.stv = k.v.map((x, j) => (e.v[j] - x) / dph(k.ph, e.ph)); } });
	K.forEach((k, i) => {
		if (k.fl === 'TD') k.tan = k.stv!;
		else if (k.fl === 'LO') k.tan = pv(i).stv!;
		else { const a = pv(i), b = nx(i); k.tan = b.v.map((x, j) => (x - a.v[j]) / (dph(a.ph, k.ph) + dph(k.ph, b.ph))); }
	});
	return K;
}
// bone lengths, metres — a 1.78 m adult, ~7.5 heads
const THIGH = 0.44, SHIN = 0.43, UARM = 0.29, FARM = 0.27;

/* ---------- poses ---------- */
const H = (x: number, y: number, z: number, pole?: V3, hd?: V3 | null): Hand => ({ s: 'hang', p: [x, y, z], pole, hd });
const C = (x: number, y: number, z: number, pole?: V3, hd?: V3 | null, via?: 'side'): Hand => ({ s: 'chest', p: [x, y, z], pole, hd, via });
const PL = (dx: number, y: number, dz: number, pole: V3, hd?: V3): Hand => ({ s: 'plant', p: [dx, y, dz], pole, hd: hd || [1, 0, 0] });
const PV = (x: number, y: number, z: number, pole?: V3): Hand => ({ s: 'pelvis', p: [x, y, z], pole });
const two = <T>(h: T): T[] => [h, h];
const Lg = (fl: number, ab = 4, tw = 0) => [fl, ab, tw];
const HANG = H(0.03, -0.52, 0.05, [-1, 0, 0.25]);
const DEF: Key = { yaw: 0, roll: 0, lift: 0, pelvis: 0, spine: 0, chest: 0, neck: 0, head: 0, hip: [[0, 4, 6], [0, 4, 6]], knee: [3, 3], foot: [0, 0], hand: [HANG, HANG], anchor: 'feet', props: [] };
const full = (P: KeyIn): Key => Object.assign({}, DEF, P);
const ANGLES = ['yaw', 'roll', 'lift', 'pelvis', 'spine', 'twist', 'chest', 'neck', 'head'] as const;
function lerpBody(A: Angles, B: Angles, t: number): Angles {
	const o = {} as Angles;
	for (const k of ANGLES) o[k] = lerp(A[k] || 0, B[k] || 0, t);
	o.hip = [0, 1].map((i) => [0, 1, 2].map((j) => lerp(A.hip[i][j], B.hip[i][j], t)));
	o.knee = [0, 1].map((i) => lerp(A.knee[i], B.knee[i], t));
	o.foot = [0, 1].map((i) => A.foot[i] + wrap(B.foot[i] - A.foot[i]) * t);
	o.groundT = lerp(A.ground === 'torso' ? 1 : A.groundT || 0, B.ground === 'torso' ? 1 : B.groundT || 0, t);
	return o;
}
function mirrorBody(b: Angles): Angles {
	return Object.assign({}, b, { twist: -(b.twist || 0), hip: [b.hip[1], b.hip[0]], knee: [b.knee[1], b.knee[0]], foot: [b.foot[1], b.foot[0]] });
}
const mirrorHand = (h: Hand): Hand => (h.s === 'world' ? Object.assign({}, h, { p: [h.p[0], h.p[1], -h.p[2]], pole: h.pole && [h.pole[0], h.pole[1], -h.pole[2]] }) : h);
const MIRROR_ANCHOR: Partial<Record<Anchor, Anchor>> = { footR: 'footL', footL: 'footR', kneeR: 'kneeL', kneeL: 'kneeR' };

/* ---------- forward kinematics ---------- */
function fk(b: Angles): Joints {
	const J = {} as Joints;
	const Ry = ry((b.yaw || 0) * D); J.Ry = Ry;
	const Rp = mm(Ry, mm(rx((b.roll || 0) * D), rz(-b.pelvis * D))); J.Rp = Rp;
	J.pelvis = [0, 1, 0];
	J.spine = add(J.pelvis, mv(Rp, [0, 0.1, 0])); const Rs = mm(Rp, mm(rz(-b.spine * D), ry((b.twist || 0) * D))); J.Rs = Rs;
	J.chest = add(J.spine, mv(Rs, [0, 0.14, 0])); const Rc = mm(Rs, rz(-b.chest * D)); J.Rc = Rc;
	J.neck = add(J.chest, mv(Rc, [0.01, 0.25, 0])); const Rn = mm(Rc, rz(-b.neck * D)); J.Rn = Rn;
	J.head = add(J.neck, mv(Rn, [0, 0.09, 0])); J.Rh = mm(Rn, rz(-b.head * D));
	J.sh = [0, 1].map((i) => add(J.chest, mv(Rc, [0, 0.205, (i ? 1 : -1) * 0.185])));
	J.legs = [0, 1].map((i) => {
		const zs = i ? 1 : -1, s = i ? -1 : 1, [fl, ab, tw] = b.hip[i];
		const hip = add(J.pelvis, mv(Rp, [0, -0.07, zs * 0.09]));
		const Rt = mm(Rp, mm(rz(fl * D), mm(rx(s * ab * D), ry(s * tw * D))));
		const knee = add(hip, mv(Rt, [0, -THIGH, 0]));
		const Rk = mm(Rt, rz(-b.knee[i] * D));
		const ank = add(knee, mv(Rk, [0, -SHIN, 0]));
		// foot: the angle that lays the sole flat, plus the pose's pitch (− toes down, + toes up, 180 = pointing back)
		const Rf = mm(Rk, rz(Math.atan2(-Rk[3], Rk[4]) + b.foot[i] * D));
		return { hip, knee, ank, Rk, heel: add(ank, mv(Rf, [-0.05, -0.045, 0])), toe: add(ank, mv(Rf, [0.17, -0.055, 0])) };
	});
	return J;
}

function ik2(S: V3, T: V3, a: number, b: number, pole: V3) {
	const d = sub(T, S); let L = len(d);
	L = clamp(L, Math.abs(a - b) + 1e-3, a + b - 1e-4);
	const u = nrm(d), x = (a * a - b * b + L * L) / (2 * L), h = Math.sqrt(Math.max(0, a * a - x * x));
	let p = sub(pole, scl(u, dt(pole, u))); p = len(p) < 1e-5 ? [0, -1, 0] : nrm(p);
	return { E: add(add(S, scl(u, x)), scl(p, h)), W: add(S, scl(u, L)) };
}

/** hands travel on arcs around the shoulder, not straight lines through the body */
function arc(S: V3, A: V3, B: V3, t: number, bias: V3): V3 {
	if (t <= 0) return A; if (t >= 1) return B;
	const a = sub(A, S), b = sub(B, S), la = len(a), lb = len(b), ua = nrm(a), ub = nrm(b);
	const c = clamp(dt(ua, ub), -1, 1);
	// the more opposed the two reaches, the more the path bows (forward, or out to the side) — continuous, never snaps
	let bp = sub(bias, scl(ua, dt(bias, ua))); if (len(bp) < 0.3) { bp = sub([0, 1, 0], scl(ua, ua[1])); if (len(bp) < 0.3) bp = sub([0, 0, 1], scl(ua, ua[2])); }
	const mid = nrm(add(add(ua, ub), scl(nrm(bp), 1.2 * Math.max(0, 0.3 - c))));
	const sl = (p: V3, q: V3, k: number) => { const w = Math.acos(clamp(dt(p, q), -1, 1)); if (w < 1e-4) return nrm(lerpV(p, q, k)); return add(scl(p, Math.sin((1 - k) * w) / Math.sin(w)), scl(q, Math.sin(k * w) / Math.sin(w))); };
	const u = t < 0.5 ? sl(ua, mid, t * 2) : sl(mid, ub, t * 2 - 1);
	return add(S, scl(u, lerp(la, lb, t)));
}
/** the lowest an elbow or a wrist goes: its own radius above the floor */
const ARM_CLEAR = 0.04;
/** an elbow that would dip under the floor swings round the shoulder–wrist line until it rests on it */
function liftElbow(S: V3, W: V3, E: V3): V3 {
	if (E[1] >= ARM_CLEAR) return E;
	const u = nrm(sub(W, S)), c = add(S, scl(u, dt(sub(E, S), u))), p = sub(E, c), q = cross(u, p);
	const amp = Math.hypot(p[1], q[1]);
	if (amp < 1e-4) return E;
	const mid = Math.atan2(q[1], p[1]), half = Math.acos(clamp((ARM_CLEAR - c[1]) / amp, -1, 1));
	const a = [mid - half, mid + half].map((x) => Math.atan2(Math.sin(x), Math.cos(x))).sort((x, y) => Math.abs(x) - Math.abs(y))[0];
	return add(c, add(scl(p, Math.cos(a)), scl(q, Math.sin(a))));
}
function resolveHand(h: Hand, i: number, J: Joints, dx?: number) {
	const zs = i ? 1 : -1, p = h.p, q = h.pole;
	if (h.s === 'chest' || h.s === 'pelvis') {
		const R = h.s === 'chest' ? J.Rc : J.Rp, o = h.s === 'chest' ? J.chest : J.pelvis;
		return { T: add(o, mv(R, [p[0], p[1], zs * p[2]])), pole: mv(R, q ? [q[0], q[1], zs * q[2]] : [-1, -0.5, 0.3 * zs]), hd: h.hd || null, via: h.via, world: false };
	}
	if (h.s === 'hang') return { T: add(J.sh[i], mv(J.Ry, [p[0], p[1], zs * p[2]])), pole: mv(J.Ry, q ? [q[0], q[1], zs * q[2]] : [-1, 0, 0.25 * zs]), hd: h.hd || null, via: h.via, world: false };
	return { T: [p[0] + (dx || 0), p[1], p[2]], pole: q || [-1, 0, 0], hd: h.hd || null, via: undefined, world: true };
}

/** foot IK to an absolute ankle target with a given pitch; the knee bends toward the pole */
function placeFoot(J: Joints, i: number, ankT: V3, pitch: number, h: V3, pole: V3) {
	const l = J.legs[i], up = [0, 1, 0], p = pitch * D;
	const fx = add(scl(h, Math.cos(p)), scl(up, Math.sin(p))), fy = add(scl(h, -Math.sin(p)), scl(up, Math.cos(p)));
	const { E: knee, W: ank } = ik2(l.hip, ankT, THIGH, SHIN, pole);
	const y = nrm(sub(knee, ank)), x = nrm(sub(h, scl(y, dt(h, y)))), z = cross(x, y);
	l.knee = knee; l.ank = ank; l.Rk = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
	l.toe = add(add(ank, scl(fx, 0.17)), scl(fy, -0.055)); l.heel = add(add(ank, scl(fx, -0.05)), scl(fy, -0.045));
}
/** ankle height that keeps the lowest point of a foot at this pitch exactly on the floor */
const footClear = (pitch: number) => { const p = pitch * D, c = Math.cos(p), sn = Math.sin(p); return Math.max(0.05 * sn + 0.045 * c + 0.042, -0.17 * sn + 0.055 * c + 0.028); };
/** foot IK: the ball of the foot stays where it was planted; the knee bends toward where FK put it */
function lockFoot(J: Joints, i: number, lk: NonNullable<Lock>, pitch: number, dx: number, w = 1) {
	if (w <= 0.001) return;
	const l = J.legs[i], h = lk.h, up = [0, 1, 0], p = pitch * D;
	const fx = add(scl(h, Math.cos(p)), scl(up, Math.sin(p))), fy = add(scl(h, -Math.sin(p)), scl(up, Math.cos(p)));
	const toe = [lk.T[0] + dx, lk.T[1], lk.T[2]];
	const ankT = lerpV(J.legs[i].ank, add(sub(toe, scl(fx, 0.17)), scl(fy, 0.055)), w);
	const pole = sub(l.knee, lerpV(l.hip, l.ank, 0.5));
	const { E: knee, W: ank } = ik2(l.hip, ankT, THIGH, SHIN, len(pole) > 1e-4 ? pole : h);
	const y = nrm(sub(knee, ank)), x = nrm(sub(h, scl(y, dt(h, y)))), z = cross(x, y);
	l.knee = knee; l.ank = ank; l.Rk = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
	const toeL = add(add(ank, scl(fx, 0.17)), scl(fy, -0.055)), heelL = add(add(ank, scl(fx, -0.05)), scl(fy, -0.045));
	const fkd = sub(ank, l.ank);
	l.toe = lerpV(add(l.toe, fkd), toeL, w); l.heel = lerpV(add(l.heel, fkd), heelL, w);
}

/* ---------- volumes: muscle over bone ---------- */
// Sizes are the US Army survey's male means (ANSUR: 50 cm across the deltoids, 41 across the acromions, thigh 62, calf 39,
// neck 40 around), a little leaner at the waist. A belly sits where the muscle does and fattens as its joint shortens it.
const pt = (o: V3, R: M3, x: number, y: number, z: number): V3 => add(o, mv(R, [x, y, z]));
/** the frame of a limb bone: y up the bone, x to the front (as near to `front` as that allows), z to the body's right */
function boneFrame(top: V3, low: V3, front: V3): M3 {
	const y = nrm(sub(top, low)), x = nrm(sub(front, scl(y, dt(front, y)))), z = cross(x, y);
	return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}
const col = (R: M3, k: number): V3 => [R[k], R[k + 3], R[k + 6]];
/** how far a leg's knee is bent, 0 straight … 1 at 140° */
const bendOf = (l: Leg) => clamp(Math.acos(clamp(dt(nrm(sub(l.knee, l.hip)), nrm(sub(l.ank, l.knee))), -1, 1)) / (140 * D), 0, 1);
function part(n: string, g = 0) {
	const L: Prim[] = [];
	return {
		part: { n, g, L } as Part,
		E: (c: V3, R: M3, r: V3, k = 0.04) => L.push({ t: 1, c, R, r, k }),
		Cp: (a: V3, b: V3, ra: number, rb: number, k = 0.04) => L.push({ t: 0, a, b, ra, rb, k })
	};
}
function bodyParts(J: Joints): Part[] {
	const { Rp, Rs, Rc, Rh, Rn } = J, T = part('trunk'), out: Part[] = [T.part];
	T.E(pt(J.pelvis, Rp, 0, -0.015, 0), Rp, [0.1, 0.1, 0.15], 0.06);
	T.E(pt(J.spine, Rs, 0.012, 0.01, 0), Rs, [0.1, 0.11, 0.138], 0.07);
	T.E(pt(J.spine, Rs, 0.004, 0.09, 0), Rs, [0.1, 0.11, 0.136], 0.07);
	T.E(pt(J.chest, Rc, 0.004, 0.085, 0), Rc, [0.116, 0.17, 0.148], 0.06);
	T.E(pt(J.chest, Rc, -0.012, 0.175, 0), Rc, [0.085, 0.07, 0.15], 0.05);
	for (const z of [-1, 1]) {
		T.E(pt(J.chest, Rc, 0.074, 0.135, z * 0.076), Rc, [0.044, 0.06, 0.078], 0.03); // pectoral
		T.Cp(pt(J.chest, Rc, -0.045, 0.1, z * 0.122), pt(J.spine, Rs, -0.05, 0.02, z * 0.07), 0.05, 0.035, 0.05); // latissimus
		T.Cp(pt(J.chest, Rc, -0.078, 0.12, z * 0.04), pt(J.pelvis, Rp, -0.068, 0.05, z * 0.036), 0.036, 0.034, 0.03); // erectors
		T.E(pt(J.pelvis, Rp, -0.012, 0.005, z * 0.118), Rp, [0.075, 0.075, 0.05], 0.05); // gluteus medius
	}
	const S = part('head');
	S.Cp(pt(J.neck, Rn, -0.012, -0.05, 0), pt(J.head, Rh, -0.008, 0.03, 0), 0.066, 0.056, 0.03);
	S.E(pt(J.head, Rh, 0.008, 0.1, 0), Rh, [0.098, 0.092, 0.078], 0.03);
	S.E(pt(J.head, Rh, 0.046, 0.045, 0), Rh, [0.058, 0.074, 0.056], 0.03);
	out.push(S.part);
	J.legs.forEach((l, i) => {
		const zs = i ? 1 : -1, bend = bendOf(l), Rk = l.Rk, xk = col(Rk, 0), zk = col(Rk, 2), u = nrm(sub(l.hip, l.knee));
		const Rt = boneFrame(l.hip, l.knee, cross(u, zk)), at = (x: number, y: number, z: number) => pt(l.hip, Rt, x, -y, zs * z), sh = (x: number, y: number, z: number) => pt(l.knee, Rk, x, -y, zs * z);
		// gluteus maximus: from the sacrum, fullest low behind the hip, tapering into the outside of the femur; folding the hip draws it long and flat
		const fold = clamp(dt(u, col(Rp, 0)) * -0.5 + (1 - dt(u, col(Rp, 1))) * 0.5, 0, 1);
		const belly = pt(J.pelvis, Rp, -0.065 + 0.013 * fold, -0.066 - 0.018 * fold, zs * 0.072), rb = 0.082 - 0.006 * fold;
		T.Cp(pt(J.pelvis, Rp, -0.05, 0.012, zs * 0.045), belly, 0.056, rb, 0.045);
		T.Cp(belly, at(-0.014, 0.165, 0.016), rb - 0.004, 0.044, 0.05);
		// the hamstrings hang from the sit bone, which stays with the pelvis
		T.Cp(pt(J.pelvis, Rp, -0.036, -0.112, zs * 0.066), at(-0.034, 0.17, 0), 0.056, 0.052, 0.05);
		const Q = part(i ? 'thighR' : 'thighL');
		Q.Cp(l.hip, l.knee, 0.078, 0.05);
		Q.E(at(0.034, 0.19, 0.004), Rt, [0.066, 0.2, 0.07]); // rectus femoris
		Q.E(at(0.016, 0.22, 0.034), Rt, [0.058, 0.18, 0.046]); // vastus lateralis
		Q.E(at(0.026, 0.355, -0.026), Rt, [0.038, 0.066, 0.034], 0.025); // vastus medialis, the teardrop
		Q.E(at(-0.036, 0.2 - 0.02 * bend, 0), Rt, [0.056 + 0.01 * bend, 0.19 - 0.02 * bend, 0.062]); // hamstrings
		Q.Cp(at(-0.005, 0.03, -0.045), at(-0.01, 0.26, -0.02), 0.066, 0.04); // adductors
		for (const z of [-1, 1]) Q.Cp(at(-0.03, 0.33, z * 0.026), sh(-0.022, 0.05, z * 0.032), 0.02, 0.014, 0.02); // the hamstring tendons either side of the knee's hollow
		Q.E(add(l.knee, scl(nrm(add(xk, col(Rt, 0))), 0.034)), Rk, [0.026, 0.034, 0.03], 0.03); // kneecap
		out.push(Q.part);
		const C2 = part(i ? 'shinR' : 'shinL'), toeward = nrm(sub(l.toe, l.heel));
		const push = clamp(Math.acos(clamp(dt(toeward, col(Rk, 1)), -1, 1)) / D - 90, 0, 50) / 50; // pointed foot, bunched calf
		C2.Cp(l.knee, l.ank, 0.046, 0.032);
		C2.E(sh(0.012, 0.13, 0.012), Rk, [0.034, 0.13, 0.034]); // tibialis
		C2.E(sh(-0.032, 0.135 - 0.015 * push, -0.02), Rk, [0.043 + 0.006 * push, 0.115 - 0.01 * push, 0.038], 0.025); // gastrocnemius, inner head: longer and lower
		C2.E(sh(-0.029, 0.115 - 0.015 * push, 0.022), Rk, [0.039 + 0.006 * push, 0.1 - 0.01 * push, 0.034], 0.025); // outer head
		C2.E(sh(-0.02, 0.215, 0), Rk, [0.034, 0.115, 0.04], 0.03); // soleus
		C2.Cp(sh(-0.034, 0.29, 0), lerpV(l.heel, l.ank, 0.3), 0.018, 0.022, 0.025); // Achilles tendon
		for (const z of [-1, 1]) C2.Cp(add(l.heel, scl(zk, z * 0.006)), add(l.toe, scl(zk, z * 0.022)), 0.042, 0.028, 0.02);
		C2.Cp(add(l.ank, scl(toeward, 0.012)), lerpV(l.heel, l.toe, 0.72), 0.036, 0.026, 0.03); // instep
		out.push(C2.part);
	});
	return out;
}
/** one arm, and the muscle that ties it to the trunk — solved after the hand, so the deltoid and the trapezius follow the arm */
function armParts(J: Joints, i: number, a: Arm, grip: boolean): Part {
	const zs = i ? 1 : -1, S = J.sh[i], T = part('girdle'), A = part(i ? 'armR' : 'armL');
	const u = nrm(sub(S, a.E)), back = nrm(sub(a.pole, scl(u, dt(a.pole, u)))), Ru = boneFrame(S, a.E, scl(back, -1));
	const fore = nrm(sub(a.W, a.E)), Rf = boneFrame(a.E, a.W, Math.abs(dt(fore, col(Ru, 1))) > 0.98 ? col(Ru, 0) : nrm(add(col(Ru, 1), scl(col(Ru, 0), 0.4))));
	const bend = clamp(Math.acos(clamp(-dt(u, fore), -1, 1)) / (140 * D), 0, 1);
	T.Cp(pt(J.neck, J.Rc, -0.03, 0.05, zs * 0.02), pt(S, J.Rc, -0.02, 0.02, -zs * 0.02), 0.046, 0.036, 0.04); // trapezius
	T.E(pt(S, J.Rc, -0.062, -0.07, -zs * 0.07), J.Rc, [0.04, 0.09, 0.07], 0.05); // shoulder blade and what covers it
	T.Cp(pt(J.chest, J.Rc, 0.07, 0.15, zs * 0.09), pt(S, Ru, 0.02, -0.06, 0), 0.044, 0.032, 0.04); // the pectoral's tendon, to the arm
	T.Cp(pt(J.chest, J.Rc, -0.05, 0.1, zs * 0.125), pt(S, Ru, -0.012, -0.07, 0), 0.046, 0.03, 0.04); // the back wall of the armpit
	T.Cp(pt(S, J.Rc, 0, 0.004, zs * 0.008), pt(S, Ru, 0.002, -0.12, 0), 0.06, 0.036, 0.035); // deltoid
	A.Cp(S, a.E, 0.044, 0.035);
	A.E(pt(S, Ru, 0.017 + 0.005 * bend, -0.165 + 0.012 * bend, 0), Ru, [0.034 + 0.01 * bend, 0.095 - 0.015 * bend, 0.036], 0.025); // biceps
	A.E(pt(S, Ru, -0.018, -0.15, 0), Ru, [0.036 + 0.005 * (1 - bend), 0.11, 0.038], 0.025); // triceps
	A.Cp(a.E, a.W, 0.037, 0.027);
	A.E(pt(a.E, Rf, 0, -0.075, 0), Rf, [0.041, 0.085, 0.045], 0.03); // forearm: all belly at the elbow, all tendon at the wrist
	A.Cp(a.W, a.H, 0.029, grip ? 0.036 : 0.027, 0.02);
	if (!grip) A.Cp(a.H, add(a.W, scl(a.hd, 0.165)), 0.023, 0.013, 0.02);
	return { n: 'arm', g: 0, L: [...T.part.L, ...A.part.L] };
}
const extY = (R: M3, r: V3) => Math.sqrt((R[3] * r[0]) ** 2 + (R[4] * r[1]) ** 2 + (R[5] * r[2]) ** 2);
const bottom = (p: Prim) => (p.t === 0 ? Math.min(p.a[1] - p.ra, p.b[1] - p.rb) : p.t === 1 ? p.c[1] - extY(p.R, p.r) : p.c[1] - p.h[1]);
const minY = (B: Part[], only?: RegExp) => Math.min(...B.filter((b) => !only || only.test(b.n)).flatMap((b) => b.L.map(bottom)));
function anchorPt(J: Joints, a?: Anchor | string): number {
	const L = J.legs, mid = (l: Leg) => (l.heel[0] + l.toe[0]) / 2;
	switch (a) {
		case 'toes': return (L[0].toe[0] + L[1].toe[0]) / 2;
		case 'knees': return (L[0].knee[0] + L[1].knee[0]) / 2;
		case 'pelvis': return J.pelvis[0];
		case 'shoulders': return (J.sh[0][0] + J.sh[1][0]) / 2;
		case 'footR': return mid(L[1]);
		case 'footL': return mid(L[0]);
		case 'kneeL': return L[0].knee[0];
		case 'kneeR': return L[1].knee[0];
		default: return (mid(L[0]) + mid(L[1])) / 2;
	}
}
const sxOf = (J: Joints, c: Ctx) => (c.sx != null ? c.sx : c.ax! - anchorPt(J, c.anchor));
function shiftJ(J: Joints, s: V3) {
	for (const k of ['pelvis', 'spine', 'chest', 'neck', 'head'] as const) J[k] = add(J[k], s);
	J.sh = J.sh.map((p) => add(p, s));
	for (const l of J.legs) for (const k of ['hip', 'knee', 'ank', 'heel', 'toe'] as const) l[k] = add(l[k], s);
}
function shiftParts(B: Part[], s: V3) { for (const b of B) for (const p of b.L) { if (p.t === 0) { p.a = add(p.a, s); p.b = add(p.b, s); } else p.c = add(p.c, s); } }

/** what a hand closes round */
const GRIPS = ['kb', 'db', 'bar', 'pole', 'cableF', 'cableUp', 'door', 'grips', 'hipbell', 'band', 'strap'];
/** the shoulder is not nailed to the ribs: the blade turns up as the arm goes overhead (1° for every 2 of the arm), slides forward with a reach and back with a pull */
function shrug(J: Joints, i: number, T: V3) {
	const d = sub(T, J.sh[i]), u = nrm(d), reach = clamp(len(d) / (UARM + FARM), 0, 1), up = clamp((dt(u, col(J.Rc, 1)) + 0.6) / 1.6, 0, 1), fwd = dt(u, col(J.Rc, 0));
	J.sh[i] = add(J.sh[i], mv(J.Rc, [0.032 * fwd * reach - 0.016 * (1 - reach), 0.055 * up * up * reach, (i ? -1 : 1) * 0.022 * up * up * reach]));
}
// half the widest gap between two dots: any thinner, and a cable falls between them and vanishes
const CORD = 0.02;
/** body angles + two hand-spec sets blended by t + two anchoring contexts → a renderable scene */
export function solve(body: Angles, hA: Hand[], hB: Hand[], t: number, cA: Ctx, cB: Ctx, props?: string[], benchAt?: number[] | null): Scene {
	const J = fk(body); let B = bodyParts(J);
	const gT = body.ground === 'torso' ? 1 : body.groundT || 0;
	const gy = gT > 0 ? lerp(minY(B), minY(B, /trunk|head/), gT) : minY(B);
	const s = [lerp(sxOf(J, cA), sxOf(J, cB), t), -gy + (body.lift || 0), 0];
	shiftJ(J, s); J.shift = s;
	if (cA.gait) {
		const g = cA.gait, s2 = [g.px - J.pelvis[0], g.py - J.pelvis[1], 0];
		shiftJ(J, s2); J.shift = add(J.shift, s2);
		for (let i = 0; i < 2; i++) placeFoot(J, i, g.legs[i].ank, g.legs[i].pitch, g.h, g.legs[i].pole || add(add(g.h, [0, 0.25, 0]), scl([0, 0, i ? 1 : -1], 0.15)));
	}
	// feet planted on both sides while the legs trade places: the hips are what travels
	if (cA.lock?.[0] && cA.lock[1] && !cA.lockW && !cA.gait) { const dz = lerp(cA.lock[0].T[2] - J.legs[0].toe[2], cA.lock[1].T[2] - J.legs[1].toe[2], 0.5); if (Math.abs(dz) > 0.01) { shiftJ(J, [0, 0, dz]); J.shift = add(J.shift, [0, 0, dz]); } }
	if (cA.lock) { for (let i = 0; i < 2; i++) { const lk = cA.lock[i]; if (lk) lockFoot(J, i, lk, body.foot[i], lk.abs ? 0 : cA.dx || 0, cA.lockW ? cA.lockW[i] : 1); } }
	B = bodyParts(J);
	{
		const top = minY(B, /trunk/), lying = Math.abs(body.pelvis) > 50;
		const dir = Math.sign(J.chest[0] - J.pelvis[0]) || 1, px = J.pelvis[0];
		const x0 = lying ? px - dir * 0.35 : px - 0.28, x1 = lying ? px + dir * 0.75 : px + 0.2;
		J.benchAt = [Math.min(x0, x1), Math.max(x0, x1), top];
	}
	J.arms = [0, 1].map((i) => {
		const A = resolveHand(hA[i], i, J, cA.dx), B = resolveHand(hB[i], i, J, cB.dx);
		shrug(J, i, lerpV(A.T, B.T, t));
		let T: V3;
		if (A.world || B.world) { T = lerpV(A.T, B.T, t); const d = len(sub(A.T, B.T)); if (d > 0.03) T[1] += (A.world && B.world ? 0.1 : 0.16) * Math.min(1, d / 0.15) * Math.sin(Math.PI * t); }
		else T = arc(J.sh[i], A.T, B.T, t, (A.via || B.via) === 'side' ? mv(J.Rc, [0, 0, i ? 1 : -1]) : mv(J.Ry, [1, 0, 0]));
		const pl = lerpV(nrm(A.pole), nrm(B.pole), t), out = mv(J.Rc, [0, 0, i ? 1 : -1]);
		const pole = nrm(add(pl, scl(out, 1.2 * Math.max(0, 0.7 - len(pl)))));
		T = [T[0], Math.max(T[1], 0.03), T[2]];
		const bent = ik2(J.sh[i], T, UARM, FARM, pole), W = bent.W, E = liftElbow(J.sh[i], W, bent.E);
		const fd = nrm(sub(W, E));
		const hd = A.hd || B.hd ? nrm(lerpV(A.hd || fd, B.hd || fd, t)) : fd;
		const Hh = add(W, scl(hd, 0.085));
		return { E, W, H: Hh, T, pole, hd };
	});
	J.arms.forEach((a, i) => B.push(armParts(J, i, a, GRIPS.some((g) => props?.includes(g)))));
	const P = props || [], W0 = J.arms[0].W, W1 = J.arms[1].W, mid = lerpV(W0, W1, 0.5);
	const cap = (a: V3, b: V3, r: number) => B.push({ n: 'prop', g: 1, L: [{ t: 0, a, b, ra: r, rb: r, k: 0 }] });
	const box = (c: V3, h: V3) => B.push({ n: 'furniture', g: 2, L: [{ t: 2, c, h, k: 0 }] }); // furniture: drawn lighter than the body
	if (P.includes('bench')) { const [x0, x1, top] = benchAt || J.benchAt; if (top > 0.05) box([(x0 + x1) / 2, top / 2, 0], [(x1 - x0) / 2, top / 2, 0.15]); }
	if (P.includes('kb')) { cap(W0, W1, 0.016); cap(add(mid, [0, -0.1, 0]), add(mid, [0, -0.1, 0]), 0.088); }
	if (P.includes('db')) for (const a of J.arms) {
		const c = add(a.W, scl(nrm(sub(a.H, a.W)), 0.045));
		cap(add(c, [0, 0, -0.1]), add(c, [0, 0, 0.1]), 0.02);
		for (const z of [-1, 1]) cap(add(c, [0, 0, z * 0.06]), add(c, [0, 0, z * 0.11]), 0.05);
	}
	if (P.includes('bar')) { const u = nrm(sub(W1, W0)); cap(add(W0, scl(u, -0.25)), add(W1, scl(u, 0.25)), 0.015); }
	if (P.includes('pole')) cap([mid[0], mid[1] - 0.03, -0.75], [mid[0], mid[1] - 0.03, 0.75], 0.025);
	if (P.includes('cableF')) cap(mid, add(mid, [0.95, 0.04, 0]), CORD);
	if (P.includes('cableUp')) cap(mid, [mid[0] + 0.04, 2.3, mid[2]], CORD);
	if (P.includes('chairs')) for (const a of J.arms) { const top = a.W[1] - 0.04, zs = Math.sign(a.W[2]) || 1; if (top > 0.05) box([a.W[0], top / 2, a.W[2] + zs * 0.16], [0.18, top / 2, 0.18]); }
	if (P.includes('door')) { const x = Math.max(J.legs[0].toe[0], J.legs[1].toe[0]) + 0.05; box([x + 0.025, 1, 0], [0.025, 1, 0.45]); cap(mid, [x, 0.95, 0], 0.02); }
	if (P.includes('wall')) box([Math.max(W0[0], W1[0]) + 0.07, 1.05, 0], [0.035, 1.05, 0.55]);
	if (P.includes('postL')) cap([W0[0] + 0.03, 0, W0[2]], [W0[0] + 0.03, 1.9, W0[2]], 0.025);
	if (P.includes('doorway')) {
		for (const a of J.arms) cap([a.W[0] + 0.03, 0, a.W[2]], [a.W[0] + 0.03, 2.05, a.W[2]], 0.03);
		cap([mid[0] + 0.03, 2.05, W0[2]], [mid[0] + 0.03, 2.05, W1[2]], 0.03);
	}
	if (P.includes('back')) { const lo = J.benchAt[2], hi = J.neck[1] - 0.02, x = Math.min(J.chest[0], J.pelvis[0]) - 0.19; box([x, (lo + hi) / 2, 0], [0.035, (hi - lo) / 2, 0.14]); }
	if (P.includes('grips')) for (const a of J.arms) cap(add(a.W, [0, 0.01, -0.07]), add(a.W, [0, 0.01, 0.07]), 0.026);
	if (P.includes('hipbell')) {
		const c = add(J.pelvis, mv(J.Rp, [0.17, -0.02, 0]));
		cap(add(c, [0, 0, -0.16]), add(c, [0, 0, 0.16]), 0.022);
		for (const z of [-1, 1]) cap(add(c, [0, 0, z * 0.13]), add(c, [0, 0, z * 0.2]), 0.06);
	}
	const R = J.legs[1];
	if (P.includes('band')) for (const i of [0, 1]) cap(J.arms[i].W, lerpV(J.legs[i].heel, J.legs[i].toe, 0.6), CORD);
	if (P.includes('strap')) for (const a of J.arms) cap(a.W, lerpV(R.heel, R.toe, 0.6), CORD);
	if (P.includes('step')) { const top = Math.min(R.heel[1] - 0.042, R.toe[1] - 0.028); if (top > 0.05) box([(R.heel[0] + R.toe[0]) / 2, top / 2, 0], [0.2, top / 2, 0.32]); }
	if (P.includes('boxR')) { const top = R.heel[1] - 0.042; if (top > 0.05) box([R.heel[0] + 0.02, top / 2, R.heel[2]], [0.14, top / 2, 0.16]); }
	if (P.includes('shinBox')) { const top = Math.min(R.ank[1], R.knee[1]) - 0.055, x = (R.ank[0] + R.knee[0]) / 2, z = (R.ank[2] + R.knee[2]) / 2; if (top > 0.1) { box([x, top - 0.04, z], [0.3, 0.03, 0.13]); for (const d of [-0.24, 0.24]) box([x + d, top / 2 - 0.04, z], [0.012, top / 2 - 0.04, 0.09]); } }
	return { P: B.map(compile), box: bounds(B.flatMap((b) => b.L)), J };
}

function bounds(L: Prim[]) {
	const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
	const put = (c: V3, r: number) => { for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c[k] - r); hi[k] = Math.max(hi[k], c[k] + r); } };
	for (const p of L) {
		if (p.t === 0) { put(p.a, p.ra); put(p.b, p.rb); }
		else if (p.t === 1) put(p.c, Math.max(...p.r));
		else { put(sub(p.c, p.h), 0.02); put(add(p.c, p.h), 0.02); }
	}
	return { lo: lo.map((v) => v - 0.03), hi: hi.map((v) => v + 0.03) };
}
/** how softly one part of the body meets the next */
const JOIN = 0.022;
function compile(b: Part): CPart {
	const widest = Math.max(JOIN, ...b.L.map((p) => p.k ?? 0));
	const { lo, hi } = bounds(b.L), c = lerpV(lo, hi, 0.5);
	const r = Math.max(...b.L.map((p) => (p.t === 0 ? Math.max(len(sub(p.a, c)) + p.ra, len(sub(p.b, c)) + p.rb) : p.t === 1 ? len(sub(p.c, c)) + Math.max(...p.r) : len(sub(p.c, c)) + len(p.h) + 0.012)));
	return {
		g: b.g, x: c[0], y: c[1], z: c[2], r: r + 0.02,
		P: b.L.map((p): CPrim => {
			const m = p.t === 0 ? lerpV(p.a, p.b, 0.5) : p.c, reach = p.t === 0 ? len(sub(p.b, p.a)) / 2 + Math.max(p.ra, p.rb) : p.t === 1 ? Math.max(...p.r) : len(p.h) + 0.012;
			const sph = { sx: m[0], sy: m[1], sz: m[2], sr: reach + widest + 0.012 };
			if (p.t === 0) { const q = sub(p.b, p.a), qq = dt(q, q); return { ...sph, t: 0, k: p.k, ax: p.a[0], ay: p.a[1], az: p.a[2], bx: q[0], by: q[1], bz: q[2], inv: qq > 1e-9 ? 1 / qq : 0, ra: p.ra, dr: p.rb - p.ra }; }
			if (p.t === 1) { const R = tr(p.R); return { ...sph, t: 1, k: p.k, cx: p.c[0], cy: p.c[1], cz: p.c[2], R, i0: 1 / p.r[0], i1: 1 / p.r[1], i2: 1 / p.r[2], j0: 1 / p.r[0] ** 2, j1: 1 / p.r[1] ** 2, j2: 1 / p.r[2] ** 2 }; }
			return { ...sph, t: 2, k: 0, cx: p.c[0], cy: p.c[1], cz: p.c[2], hx: p.h[0], hy: p.h[1], hz: p.h[2] };
		})
	};
}

/** the ink of a fully lit patch of skin */
const LIT = 0.24;
const smooth = (x: number) => x * x * (3 - 2 * x);
let HITPROP = false, HITFURN = false;
/** signed distance to the scene; past `lim` nobody asks how far, and a marching `step` settles for the bounding sphere of a part still far off */
function sd(P: CPart[], x: number, y: number, z: number, lim = 1e9, step = false) {
	let body = lim, prop = lim, furn = lim;
	for (let n = 0; n < P.length; n++) {
		const b = P[n], far = Math.sqrt((x - b.x) ** 2 + (y - b.y) ** 2 + (z - b.z) ** 2) - b.r;
		if (far > (b.g === 0 ? body + JOIN : b.g === 1 ? prop : furn)) continue;
		let m = 1e9;
		if (step && far > 0.06) m = far;
		else for (let i = 0; i < b.P.length; i++) {
			const p = b.P[i]; let d: number;
			if (p.t === 0) {
				const px = x - p.ax, py = y - p.ay, pz = z - p.az;
				let h = (px * p.bx + py * p.by + pz * p.bz) * p.inv; h = h < 0 ? 0 : h > 1 ? 1 : h;
				const qx = px - p.bx * h, qy = py - p.by * h, qz = pz - p.bz * h;
				d = Math.sqrt(qx * qx + qy * qy + qz * qz) - (p.ra + p.dr * h);
			} else if (p.t === 1) {
				const px = x - p.cx, py = y - p.cy, pz = z - p.cz, R = p.R;
				const lx = R[0] * px + R[1] * py + R[2] * pz, ly = R[3] * px + R[4] * py + R[5] * pz, lz = R[6] * px + R[7] * py + R[8] * pz;
				const k0 = Math.sqrt((lx * p.i0) ** 2 + (ly * p.i1) ** 2 + (lz * p.i2) ** 2), k1 = Math.sqrt((lx * p.j0) ** 2 + (ly * p.j1) ** 2 + (lz * p.j2) ** 2);
				d = k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -0.01;
			} else {
				const qx = Math.abs(x - p.cx) - p.hx, qy = Math.abs(y - p.cy) - p.hy, qz = Math.abs(z - p.cz) - p.hz;
				d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 0.012;
			}
			if (m === 1e9 || p.k === 0) m = Math.min(m, d);
			else { const h = Math.max(p.k - Math.abs(m - d), 0) / p.k; m = Math.min(m, d) - h * h * p.k * 0.25; }
		}
		if (b.g === 0) { if (body === lim) body = Math.min(m, lim); else { const h = Math.max(JOIN - Math.abs(body - m), 0) / JOIN; body = Math.min(body, m) - h * h * JOIN * 0.25; } }
		else if (b.g === 1) { if (m < prop) prop = m; }
		else if (m < furn) furn = m;
	}
	const m = Math.min(body, prop, furn);
	HITPROP = m === prop && prop < body; HITFURN = m === furn && furn < body && furn < prop;
	return m;
}

/* ---------- camera + sampling into the grid ---------- */
function camera(cam: Camera) {
	const yaw = cam.yaw * D, pit = cam.pitch * D;
	const f = [-Math.sin(yaw) * Math.cos(pit), -Math.sin(pit), -Math.cos(yaw) * Math.cos(pit)];
	const r = [Math.cos(yaw), 0, -Math.sin(yaw)], u = cross(r, f);
	return { f, r, u, C: cam.center, S: cam.span };
}
/** ray-march the scene from the camera into an N × N grid of dots, lit from the upper left; the floor carries the contact shadow */
export function render(scene: Scene, cam: Camera, N: number, ground?: Ground | null): Grid {
	const gv = ground && ground.gravel, go = ground ? ground.o : [0, 0, 0];
	const { P, box } = scene, K = camera(cam), { f, r, u, C, S } = K, pitch = S / N;
	const Lt = nrm(add(add(scl(f, -0.7), scl(u, 0.75)), scl(r, -0.3)));
	const fh = nrm([f[0], 0, f[2]]);
	const kind = new Uint8Array(N * N), val = new Float32Array(N * N), deep = new Float32Array(N * N).fill(1e9);
	const e = 0.006;
	for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
		const sx = (i + 0.5 - N / 2) * pitch, sy = (N / 2 - j - 0.5) * pitch;
		const O = [C[0] + r[0] * sx + u[0] * sy - f[0] * 4, C[1] + r[1] * sx + u[1] * sy - f[1] * 4, C[2] + r[2] * sx + u[2] * sy - f[2] * 4];
		let t0 = 0, t1 = 9, miss = false;
		for (let k = 0; k < 3; k++) {
			if (Math.abs(f[k]) < 1e-9) { if (O[k] < box.lo[k] || O[k] > box.hi[k]) { miss = true; break; } continue; }
			let a = (box.lo[k] - O[k]) / f[k], b = (box.hi[k] - O[k]) / f[k]; if (a > b) { const tmp = a; a = b; b = tmp; }
			t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) { miss = true; break; }
		}
		const idx = j * N + i, near: CPart[] = [];
		// only the parts this ray can touch are worth marching to
		let in0 = 1e9, out1 = 0;
		if (!miss) for (const b of P) {
			const x = b.x - O[0], y = b.y - O[1], z = b.z - O[2], a = x * f[0] + y * f[1] + z * f[2], rr = b.r + JOIN, w = rr * rr - (x * x + y * y + z * z - a * a);
			if (w <= 0) continue;
			// …and of a part, only the muscles close enough to this ray to touch it or blend into what it touches
			const Q = b.P.filter((q) => { const px = q.sx - O[0], py = q.sy - O[1], pz = q.sz - O[2], c = px * f[0] + py * f[1] + pz * f[2]; return px * px + py * py + pz * pz - c * c < q.sr * q.sr; });
			if (!Q.length) continue;
			near.push(Q.length === b.P.length ? b : { ...b, P: Q });
			const h = Math.sqrt(w); in0 = Math.min(in0, a - h); out1 = Math.max(out1, a + h);
		}
		t0 = Math.max(t0, in0); t1 = Math.min(t1, out1);
		if (near.length) {
			let t = t0, hit = false;
			for (let s = 0; s < 64 && t < t1; s++) {
				const d = sd(near, O[0] + f[0] * t, O[1] + f[1] * t, O[2] + f[2] * t, 1e9, true);
				if (d < 0.003) { hit = true; break; }
				t += d * 0.9;
			}
			if (hit) {
				const x = O[0] + f[0] * t, y = O[1] + f[1] * t, z = O[2] + f[2] * t;
				sd(near, x, y, z); const prop = HITPROP, furn = HITFURN;
				const a = sd(near, x + e, y - e, z - e), b = sd(near, x - e, y - e, z + e), c = sd(near, x - e, y + e, z - e), dd = sd(near, x + e, y + e, z + e);
				const n = nrm([a - b - c + dd, -a - b + c + dd, -a + b - c + dd]);
				const diff = Math.max(0, dt(n, Lt));
				const ao = clamp(sd(P, x + n[0] * 0.07, y + n[1] * 0.07, z + n[2] * 0.07, 0.07) / 0.07, 0, 1);
				const rim = 1 - Math.abs(dt(n, f));
				let ink = 1 - (0.1 + 0.9 * diff) * (0.6 + 0.4 * ao);
				ink = clamp(LIT + (1 - LIT) * smooth(clamp((ink - 0.12) / 0.78, 0, 1)) + 0.3 * rim ** 3, 0, 1);
				deep[idx] = t;
				kind[idx] = prop || furn ? 3 : 2; val[idx] = furn ? 0.08 + 0.4 * ink : prop ? Math.max(ink, 0.72) : ink;
				continue;
			}
		}
		if (f[1] < 0) {
			const tf = -O[1] / f[1], X = O[0] + f[0] * tf, Z = O[2] + f[2] * tf;
			const depth = (X - C[0]) * fh[0] + (Z - C[2]) * fh[2];
			if (depth < (gv ? 0.85 : 0.55)) {
				kind[idx] = 1; val[idx] = Math.pow(clamp(1 - sd(P, X, 0, Z, 0.22) / 0.22, 0, 1), 1.6);
				if (gv) { const gx = Math.floor((X + go[0]) / 0.11), gz = Math.floor((Z + go[2]) / 0.11), hsh = Math.sin(gx * 127.1 + gz * 311.7) * 43758.5453; if (hsh - Math.floor(hsh) < 0.13) kind[idx] = 4; }
			}
		}
	}
	// where a near limb crosses the body behind it, the body steps back a dot, so an arm reads as an arm and not as more chest
	const shade = val.slice();
	for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
		const k = j * N + i;
		if (kind[k] !== 2) continue;
		let gap = 0;
		for (const n of [k - 1, k + 1, k - N, k + N]) if (kind[n] >= 2 && kind[n] < 4) gap = Math.max(gap, deep[k] - deep[n]);
		if (gap > 0.07) val[k] = shade[k] * lerp(0.45, 0.05, clamp((gap - 0.07) / 0.1, 0, 1));
	}
	const proj = (p: V3) => { const q = sub(p, C); return [dt(q, r) / pitch + N / 2, N / 2 - dt(q, u) / pitch]; };
	return { N, kind, val, proj };
}

const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const dith = (v: number, i: number, j: number) => v > (BAYER[j & 3][i & 3] + 0.5) / 16;
/** a dot's radius as a fraction of its cell, and which colour it takes — 0 radius draws nothing */
export function dotAt(R: Grid, i: number, j: number, style: 'halftone' | '1bit'): { rad: number; c: 'ink' | 'gravel' | 'grid' | 'floor' } {
	const N = R.N, k = R.kind[j * N + i], v = R.val[j * N + i];
	if (k === 4) return { rad: style === '1bit' ? (dith(0.35, i, j) ? 0.3 : 0) : 0.13 + 0.25 * v, c: v > 0.3 ? 'ink' : 'gravel' };
	if (style === '1bit') {
		if (k >= 2) return { rad: dith(v * 0.9 + 0.1, i, j) ? 0.36 : 0, c: 'ink' };
		if (k === 1) return { rad: v > 0.08 && dith(v * 0.75, i, j) ? 0.36 : 0, c: 'ink' };
		return { rad: 0.06, c: 'grid' };
	}
	if (k >= 2) return { rad: 0.16 + 0.32 * v, c: 'ink' };
	if (k === 1) return v > 0.05 ? { rad: 0.08 + 0.3 * v, c: 'ink' } : { rad: 0.085, c: 'floor' };
	return { rad: 0.06, c: 'grid' };
}
/** paint a sampled grid; style 'halftone' (dot size = shade) or '1bit' (one dot size, dithered) — one fill per colour, since no two dots overlap */
export function draw(ctx: CanvasRenderingContext2D, size: number, R: Grid, style: 'halftone' | '1bit', col: Inks) {
	const N = R.N, p = size / N;
	const inks = { ink: col.ink, gravel: col.gravel || '#A8A18B', grid: col.grid, floor: col.floor };
	const byInk = new Map<string, number[]>();
	for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
		const { rad, c } = dotAt(R, i, j, style), fill = inks[c];
		if (rad <= 0 || !fill) continue;
		let dots = byInk.get(fill);
		if (!dots) byInk.set(fill, (dots = []));
		dots.push((i + 0.5) * p, (j + 0.5) * p, rad * p);
	}
	ctx.clearRect(0, 0, size, size);
	for (const [fill, d] of byInk) {
		ctx.fillStyle = fill;
		ctx.beginPath();
		for (let k = 0; k < d.length; k += 3) { ctx.moveTo(d[k] + d[k + 2], d[k + 1]); ctx.arc(d[k], d[k + 1], d[k + 2], 0, 6.2832); }
		ctx.fill();
	}
}
/** the skeleton over the dots: bones, joints, and the dashed targets the hands reach for */
export function drawRig(ctx: CanvasRenderingContext2D, size: number, R: Grid, J: Joints, col: { ink: string; bone: string; joint: string }) {
	const p = size / R.N, P = (q: V3) => { const s = R.proj(q); return [s[0] * p, s[1] * p]; };
	const head = add(J.head, mv(J.Rh, [0.012, 0.2, 0]));
	const chains = [[J.pelvis, J.spine, J.chest, J.neck, J.head, head]];
	for (let i = 0; i < 2; i++) {
		const l = J.legs[i], a = J.arms[i];
		chains.push([J.pelvis, l.hip, l.knee, l.ank, l.toe], [l.ank, l.heel], [J.chest, J.sh[i], a.E, a.W, a.H]);
	}
	ctx.lineCap = 'round'; ctx.lineJoin = 'round';
	const lw = Math.max(2.5, size / 140);
	for (const pass of [[col.ink, lw + 3], [col.bone, lw]] as const) for (const ch of chains) { ctx.beginPath(); ch.forEach((q, k) => { const s = P(q); if (k) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]); }); ctx.strokeStyle = pass[0]; ctx.lineWidth = pass[1]; ctx.stroke(); }
	const joints = [J.pelvis, J.spine, J.chest, J.neck, J.head, ...J.sh, ...J.legs.flatMap((l) => [l.hip, l.knee, l.ank]), ...J.arms.flatMap((a) => [a.E, a.W])];
	for (const q of joints) { const s = P(q); ctx.beginPath(); ctx.arc(s[0], s[1], Math.max(3, size / 110), 0, 6.2832); ctx.fillStyle = col.joint; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = col.ink; ctx.stroke(); }
	for (const a of J.arms) { const s = P(a.T); ctx.beginPath(); ctx.arc(s[0], s[1], Math.max(5, size / 70), 0, 6.2832); ctx.setLineDash([3, 3]); ctx.strokeStyle = col.ink; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]); }
}

/* ---------- waypoints: the shapes every pose is entered from and left to ---------- */
const PLANT0 = PL(0.0, 0.035, -0.015, [-1, 0, 0.3]);
const ARMS_SIDE = PL(0.5, 0.035, 0.08, [0, 0, 1]);
const WAYPOINTS: Record<Waypoint, KeyIn> = {
	stand: { chest: 2, neck: -2 },
	kneel: { chest: 2, neck: -2, hip: [Lg(0), Lg(90)], knee: [90, 90], foot: [198, 0], hand: two(H(0.1, -0.5, 0.06)), anchor: 'footR' },
	heels: { pelvis: 15, chest: 2, neck: -2, hip: two(Lg(75, 6)), knee: [150, 150], foot: [198, 198], hand: two(H(0.2, -0.42, 0.08)), anchor: 'knees' },
	floor: { pelvis: 80, head: 8, hip: two(Lg(80)), knee: [90, 90], foot: [198, 198], hand: two(PLANT0), anchor: 'knees' },
	sit: { pelvis: -12, hip: two(Lg(78)), knee: [0, 0], foot: [90, 90], hand: two(PL(-0.12, 0.035, 0.05, [1, 0, 0.3])), anchor: 'pelvis' },
	back: { pelvis: -90, hip: two(Lg(45, 6)), knee: [90, 90], hand: two(ARMS_SIDE), anchor: 'pelvis' },
	prone: { pelvis: 90, hip: two(Lg(0)), knee: [0, 0], foot: [198, 198], hand: two(PL(0.22, 0.03, -0.03, [-0.2, -1, 0.2])), anchor: 'pelvis' },
	bench: { pelvis: -3, spine: -2, hip: two(Lg(86, 12, 10)), knee: [88, 88], hand: two(H(0.24, -0.42, 0.08)), anchor: 'pelvis', props: ['bench'] },
	benchback: { pelvis: -90, hip: two(Lg(0, 8)), knee: [90, 90], hand: two(C(0.1, -0.1, 0.3)), anchor: 'feet', props: ['bench'] },
	benchprone: { pelvis: 90, lift: 0.5, hip: two(Lg(0)), knee: [0, 0], foot: [198, 198], hand: two(C(0.35, 0.25, 0.2, [1, 0, 0.5])), anchor: 'pelvis', props: ['bench'] }
};
const GRAPH: Record<Waypoint, Waypoint[]> = { stand: ['kneel', 'bench', 'benchprone'], kneel: ['stand', 'heels'], heels: ['kneel', 'floor', 'sit'], floor: ['heels', 'prone'], sit: ['heels', 'back'], back: ['sit'], prone: ['floor'], bench: ['stand', 'benchback'], benchback: ['bench'], benchprone: ['stand'] };
const WPN: Record<Waypoint, string> = { stand: 'Stand', kneel: 'Half-kneel', heels: 'Sit back', floor: 'All fours', sit: 'Sit', back: 'Lie back', prone: 'Lie face-down', bench: 'Bench', benchback: 'Lie on bench', benchprone: 'Bench, face-down' };

/* ---------- the library — names and aliases match plans.ts, so figureFor(name) keeps working ---------- */
const UP = C(0.03, 0.81, 0.17, [0, 0, 1]);
const GOB = C(0.19, 0.155, 0.055, [-0.1, -1, 0.35], [0.2, 1, 0]);
const DB0 = H(0.05, -0.545, 0.06, [-1, 0, 0.1]), DB1 = H(-0.1, -0.57, -0.02, [-1, 0, 0.3]);
const SEAT: KeyIn = { pelvis: -3, spine: -2, chest: -2, hip: two(Lg(86, 12, 10)), knee: [88, 88], anchor: 'pelvis' };
const BACK: KeyIn = { pelvis: -90, hip: two(Lg(45, 6)), knee: [90, 90], hand: two(ARMS_SIDE), anchor: 'feet' };
const FOURS: KeyIn = { pelvis: 80, head: 8, hip: two(Lg(80)), knee: [90, 90], foot: [198, 198], hand: two(PLANT0), anchor: 'knees' };
const RUNARMS: Hand[] = [C(-0.12, -0.12, 0.2, [-1, 0, 0.3]), C(0.18, -0.04, 0.18, [-1, 0, 0.3])];
const WIDE: Hand[] = [PL(0.02, 0.03, 0.54, [1, 0, 0], [0, 0, -1]), PL(0.02, 0.03, 0.54, [1, 0, 0], [0, 0, 1])];
const TARM = C(0, 0.2, 0.74, [0, 1, 0]);
const X = (o: KeyIn, p: KeyIn): KeyIn => Object.assign({}, o, p);
const HIPS: Hand = { s: 'pelvis', p: [0, 0.05, 0.19], pole: [-0.3, 0, 1], hd: [0.6, -0.5, 0] };

const LIB: [string, FigureDef[]][] = [
	['Lifts', [
		{ id: 'goblet', name: 'Goblet Squat', kind: 'rep', tempo: [3, 1, 1, 0], labels: ['Lower', 'Pause', 'Drive', 'Top'], ecc: true, props: ['kb'],
			cue: 'hips drop between the heels, knees forward, torso tips just enough to keep the bell over mid-foot',
			k0: { neck: -2, hip: two(Lg(4, 8, 24)), knee: [4, 4], hand: two(GOB) },
			k1: { pelvis: 28, spine: 0, neck: -12, head: -4, hip: two(Lg(114, 27, 0)), knee: [121, 121], hand: two(GOB) } },
		{ id: 'rdl', name: 'Romanian Deadlift', kind: 'rep', tempo: [3, 0, 1, 1], labels: ['Hinge', 'Bottom', 'Stand', 'Squeeze'], ecc: true, props: ['db'],
			cue: 'hips travel back, knees stay soft, back flat; the bar slides down the thighs',
			k0: { chest: 2, hip: two(Lg(0, 4, 4)), knee: [4, 4], hand: two(DB0) },
			k1: { pelvis: 62, spine: 4, chest: 2, neck: -12, head: -6, hip: two(Lg(78, 4, 4)), knee: [18, 18], hand: two(DB1) } },
		{ id: 'hinge', name: 'Hip hinges', kind: 'rep', tempo: [2, 0, 1, 1], labels: ['Hinge', 'Bottom', 'Stand', 'Squeeze'], ecc: true,
			cue: 'hands on the hips, knees soft; the hips go straight back and the flat back tips forward, then stand tall',
			k0: { chest: 2, hip: two(Lg(0, 4, 4)), knee: [4, 4], hand: two(HIPS) },
			k1: { pelvis: 62, spine: 6, chest: 4, neck: -12, head: -6, hip: two(Lg(74, 4, 4)), knee: [20, 20], hand: two(HIPS) } },
		{ id: 'kbdl', name: 'KB Deadlift', kind: 'rep', tempo: [2, 0, 1, 1], labels: ['Lower', 'Floor', 'Stand', 'Lockout'], ecc: true, props: ['kb'],
			cue: 'standing tall with the bell hanging; knees and hips bend together and the bell goes to the floor between the feet',
			k0: { chest: 2, hip: two(Lg(0, 6, 8)), knee: [4, 4], hand: two(H(0.08, -0.5, -0.12, [-1, 0, 0.2])) },
			k1: { pelvis: 58, spine: 6, chest: 4, neck: -14, head: -4, hip: two(Lg(105, 10, 10)), knee: [70, 70], hand: two(H(0.04, -0.52, -0.12, [-1, 0, 0.2])) } },
		{ id: 'ohp', name: 'Shoulder Press', base: 'bench', kind: 'rep', tempo: [1, 0, 2, 1], labels: ['Press', 'Lockout', 'Lower', 'Reset'], ecc: false, props: ['bench', 'back', 'grips'], yaw: 50, pitch: 8,
			cue: 'seated against the back pad; the handles start beside the shoulders with the elbows under them, and go straight up',
			k0: X(SEAT, { hand: two(C(0.12, 0.27, 0.27, [0.15, -1, 0.1], [0, 1, 0])) }), k1: X(SEAT, { hand: two(C(0.05, 0.74, 0.2, [0.3, -0.3, 1], [0, 1, 0])) }) },
		{ id: 'row', name: 'Seated Row', base: 'bench', kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Pull', 'Squeeze', 'Return', 'Reach'], ecc: false, props: ['bench', 'cableF'],
			cue: 'seated, feet braced, torso still; the handle comes to the ribs and the elbow passes behind',
			k0: { pelvis: 10, spine: 4, hip: two(Lg(80, 8, 4)), knee: [70, 70], hand: two(C(0.52, 0.05, 0.12, [-1, -0.3, 0.4])), anchor: 'pelvis' },
			k1: { pelvis: -6, spine: -4, chest: -4, hip: two(Lg(80, 8, 4)), knee: [70, 70], hand: two(C(0.12, -0.02, 0.17, [-1, -0.2, 0.5])), anchor: 'pelvis' } },
		{ id: 'bandrow', name: 'Band Row', base: 'sit', kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Pull', 'Squeeze', 'Return', 'Reach'], ecc: false, props: ['band'], yaw: 22, pitch: 12,
			cue: 'seated on the floor, legs long, the band round the soles; the hands come to the ribs and the elbows pass behind',
			k0: { pelvis: 6, spine: 4, hip: two(Lg(93, 3)), knee: [4, 4], foot: [90, 90], hand: two(C(0.5, 0.02, 0.1, [-0.6, -1, 0.3])), anchor: 'pelvis' },
			k1: { pelvis: -6, chest: -4, hip: two(Lg(81, 3)), knee: [4, 4], foot: [90, 90], hand: two(C(0.13, 0, 0.17, [-1, -0.2, 0.4])), anchor: 'pelvis' } },
		{ id: 'plank', name: 'Long-Lever Plank', aliases: ['Plank', 'Forearm Plank', 'Elbow Plank'], base: 'floor', kind: 'hold', hold: 45, breath: [2, 3], plantRef: 1,
			cue: 'a hold: elbows well ahead of the shoulders, one straight line from ear to heel. No pulse — just a breath',
			k0: { pelvis: 79, head: 6, hip: two(Lg(2, 3)), knee: [2, 2], foot: [-78, -78], hand: two(PL(0.36, 0.03, -0.075, [-0.3, -1, 0.2])), anchor: 'toes' },
			k1: { pelvis: 84, head: 6, hip: two(Lg(0, 3)), knee: [0, 0], foot: [-78, -78], hand: two(PL(0.36, 0.03, -0.075, [-0.3, -1, 0.2])), anchor: 'toes' } },
		{ id: 'lunge', name: 'DB Reverse Lunge', aliases: ['Reverse Lunge'], kind: 'rep', tempo: [2, 0, 1, 0], labels: ['Step back', 'Bottom', 'Drive', 'Top'], ecc: true, props: ['db'], yaw: 25, swing: { leg: 0, knee: 40, hip: 18 },
			cue: 'front foot planted, shin vertical; the rear foot steps back onto its toes and the rear knee drops under the hip',
			k0: { chest: 2, hip: two(Lg(0, 4, 4)), knee: [3, 3], hand: two(DB0), anchor: 'footR' },
			k1: { pelvis: 4, neck: -4, hip: [Lg(1, 4, 2), Lg(92, 3, -2)], knee: [100, 90], foot: [-76, 0], hand: two(DB0), anchor: 'footR' } },
		{ id: 'chest', name: 'Chest Press', base: 'bench', kind: 'rep', tempo: [1, 0, 2, 0], labels: ['Press', 'Straight', 'Back', 'Chest'], ecc: false, props: ['bench', 'back', 'grips'], yaw: 32,
			cue: 'seated against the back pad; the handles go straight out from mid-chest until the arms are nearly straight',
			k0: X(SEAT, { hand: two(C(0.2, 0.08, 0.27, [-1, -0.1, 0.7], [1, 0, 0])) }),
			k1: X(SEAT, { hand: two(C(0.55, 0.1, 0.19, [-0.3, -0.2, 1], [1, 0, 0])) }) },
		{ id: 'pulldown', name: 'Lat Pulldown', base: 'bench', kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Pull', 'Squeeze', 'Return', 'Stretch'], ecc: false, props: ['bench', 'bar', 'cableUp'], yaw: 40,
			cue: 'seated under the cable; the bar is pulled from full stretch to the collarbones, chest up',
			k0: X(SEAT, { pelvis: -4, hand: two(C(0.12, 0.8, 0.3, [-0.2, -0.3, 1])) }),
			k1: X(SEAT, { pelvis: -10, spine: -4, chest: -6, hand: two(C(0.16, 0.24, 0.3, [-0.3, -1, 0.8])) }) },
		{ id: 'bridge', name: 'DB Glute Bridge', aliases: ['Bridges'], base: 'back', lock: [true, true], kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Drive', 'Squeeze', 'Lower', 'Floor'], ecc: false, props: ['hipbell'], pitch: 14,
			cue: 'shoulders on the floor, feet flat and close, the bell across the hips; the hips drive up until hip and knee are in line',
			k0: X(BACK, { hand: two(PV(0.15, -0.05, 0.22, [0, 0.2, 1])), anchor: 'shoulders', ground: 'torso' }), k1: X(BACK, { pelvis: -115, neck: 14, hip: two(Lg(0, 6)), knee: [118, 118], hand: two(PV(0.15, -0.05, 0.22, [0, 0.2, 1])), anchor: 'shoulders', ground: 'torso' }) },
		{ id: 'calf', name: 'Standing Calf Raise', aliases: ['Single-leg Calf Raise'], kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Rise', 'Squeeze', 'Lower', 'Floor'], ecc: false,
			cue: 'the whole body rises on the toes — the heel lifts, the toe never does',
			k0: { chest: 2, neck: -2, anchor: 'toes' }, k1: { chest: 2, neck: -2, foot: [-32, -32], anchor: 'toes' } },
		{ id: 'gobletdeep', name: 'Deep Goblet Squat', kind: 'rep', tempo: [3, 1, 1, 0], labels: ['Lower', 'Pause', 'Drive', 'Top'], ecc: true, props: ['kb'],
			cue: 'same squat, hips all the way down to the calves, torso tips a little more',
			k0: { neck: -2, hip: two(Lg(4, 8, 24)), knee: [4, 4], hand: two(GOB) },
			k1: { pelvis: 24, spine: 4, neck: -12, head: -4, hip: two(Lg(134, 28, -14)), knee: [143, 143], hand: two(GOB) } },
		{ id: 'facepull', name: 'Face Pull', aliases: ['Band Face Pull'], kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Pull', 'Hold', 'Return', 'Reach'], ecc: false, props: ['cableF'], yaw: 30,
			cue: 'split stance, cable at face height; the rope comes to the eyes with the elbow high and travelling behind',
			k0: { chest: 2, hip: [Lg(-12), Lg(12)], knee: [0, 8], hand: two(C(0.55, 0.25, 0.1, [-0.5, 0, 1])) },
			k1: { chest: 0, hip: [Lg(-12), Lg(12)], knee: [0, 8], hand: two(C(0.16, 0.42, 0.3, [-0.6, 0.5, 1])) } },
		{ id: 'legcurl', name: 'Leg Curl', base: 'bench', kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Curl', 'Squeeze', 'Back', 'Straight'], ecc: false, props: ['bench', 'back'], yaw: 14,
			cue: 'seated against the back pad, thighs still; the heels curl down and under the seat, then the legs straighten slowly',
			k0: { pelvis: -8, spine: -2, lift: 0.62, ground: 'torso', hip: two(Lg(82, 6)), knee: [6, 6], foot: [70, 70], hand: two(H(0.06, -0.5, 0.06)), anchor: 'pelvis' },
			k1: { pelvis: -8, spine: -2, lift: 0.62, ground: 'torso', hip: two(Lg(82, 6)), knee: [108, 108], foot: [-10, -10], hand: two(H(0.06, -0.5, 0.06)), anchor: 'pelvis' } },
		{ id: 'cph', name: 'Copenhagen Plank', base: 'sit', kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Lift', 'Hold', 'Lower', 'Floor'], ecc: false, props: ['shinBox'], yaw: 28, pitch: 14, free: [0, 1],
			cue: 'side plank on the forearm, the top knee and shin on a bench; the bottom leg lifts to meet it, and lowers',
			k0: { roll: -76, hip: [Lg(0, 2, 0), Lg(7, 15, -1)], knee: [2, 94], foot: [-20, 40], hand: [PL(0.27, 0.03, 0, [0, -1, 0.35]), C(0.02, -0.26, 0.2, [-0.6, 0, 1])], anchor: 'pelvis' },
			k1: { roll: -76, lift: 0.24, hip: [Lg(0, -18, 0), Lg(7, 15, -1)], knee: [2, 94], foot: [-20, 40], hand: [PL(0.27, 0.03, 0, [0, -1, 0.35]), C(0.02, -0.26, 0.2, [-0.6, 0, 1])], anchor: 'pelvis' } },
		{ id: 'deadbug', name: 'Dead Bug', base: 'back', kind: 'rep', tempo: [2, 1, 2, 0], labels: ['Reach', 'Hold', 'Return', '—'], ecc: false, alt: true, yaw: 25, pitch: 16,
			cue: 'on the back, arms up, knees at 90°; one arm reaches overhead as the opposite leg extends, low back stays down',
			k0: { pelvis: -90, hip: two(Lg(90, 8)), knee: [90, 90], foot: [55, 55], hand: two(C(0.6, 0.12, 0.18, [0, 0, 1])), anchor: 'pelvis' },
			k1: { pelvis: -90, hip: [Lg(90, 8), Lg(18, 8)], knee: [90, 10], foot: [55, 62], hand: [C(0.1, 0.78, 0.2, [0, 0, 1]), C(0.6, 0.12, 0.18, [0, 0, 1])], anchor: 'pelvis' } },
		{ id: 'sideplank', name: 'Side Plank', base: 'sit', kind: 'hold', hold: 30, breath: [2, 3], yaw: 38, pitch: 12, free: [0, 1],
			cue: 'a hold on the forearm, one straight line from shoulder to heel, top arm to the ceiling. A breath, no pulse',
			k0: { roll: -84, hip: [Lg(0, 1), Lg(0, -13)], knee: [0, 0], foot: [-8, -8], hand: [PL(0.27, 0.03, 0, [0, -1, 0.35]), C(0, 0.2, 0.72, [0, 1, 0])], anchor: 'pelvis' },
			k1: { roll: -82, hip: [Lg(0, 1), Lg(0, -13)], knee: [0, 0], foot: [-8, -8], hand: [PL(0.27, 0.03, 0, [0, -1, 0.35]), C(0, 0.2, 0.72, [0, 1, 0])], anchor: 'pelvis' } }
	]],
	['Stretches', [
		{ id: 'calfstretch', name: 'Calf stretch', kind: 'stretch', hold: 45, breath: [3, 5], props: ['wall'], yaw: 20, plantRef: 1,
			cue: 'hands on the wall, rear leg straight with the heel down; the hips move toward the wall',
			k0: { pelvis: 8, hip: [Lg(-3), Lg(39)], knee: [14, 30], hand: two(PL(0.26, 1.3, 0, [-0.3, -1, 0.5], [0, 1, 0])), anchor: 'footR' },
			k1: { pelvis: 16, spine: -3, hip: [Lg(-10), Lg(50)], knee: [2, 53], hand: two(PL(0.26, 1.3, 0, [-0.3, -1, 0.5], [0, 1, 0])), anchor: 'footR' } },
		{ id: 'hipflexor', name: 'Hip flexor stretch', base: 'kneel', kind: 'stretch', hold: 45, breath: [3, 5], yaw: 20,
			cue: 'half-kneeling, back knee on the mat, hands on the front knee; the hips glide forward while the torso stays tall',
			k0: { hip: [Lg(-3, 3), Lg(93, 3)], knee: [87, 93], foot: [198, 0], hand: two(H(0.25, -0.42, -0.04)), anchor: 'footR' },
			k1: { pelvis: 12, spine: -9, chest: -6, hip: [Lg(-20, 3), Lg(108, 3)], knee: [58, 121], foot: [198, 0], hand: two(H(0.3, -0.4, -0.04)), anchor: 'footR' } },
		{ id: 'hamstring', name: 'Hamstring stretch', kind: 'stretch', hold: 45, breath: [3, 5], props: ['boxR'], yaw: 20,
			cue: 'heel up on a box, toes up, leg straight; the hinge comes from the hips, back flat',
			k0: { pelvis: 10, hip: [Lg(10), Lg(75)], knee: [3, 0], foot: [0, 70], hand: two(C(0.32, -0.28, 0.15)), anchor: 'footL' },
			k1: { pelvis: 28, spine: 16, chest: 10, neck: -8, hip: [Lg(28), Lg(93)], knee: [3, 0], foot: [0, 70], hand: two(C(0.4, -0.16, 0.12)), anchor: 'footL' } },
		{ id: 'figure4', name: 'Figure-4 stretch', base: 'back', kind: 'stretch', hold: 45, breath: [3, 5], yaw: -20, pitch: 42,
			cue: 'on the back, one ankle crossed over the other knee; the hands draw that bottom thigh in toward the chest',
			k0: { pelvis: -90, hip: [Lg(68, 6), Lg(74, 38, 90)], knee: [95, 92], foot: [30, 0], hand: [PV(0.31, -0.12, 0.14, [0, 1, 1]), PV(0.31, -0.12, -0.04, [0, 1, 1])], anchor: 'pelvis' },
			k1: { pelvis: -90, hip: [Lg(90, 6), Lg(96, 38, 90)], knee: [95, 92], foot: [52, 0], hand: [PV(0.31, 0, 0.14, [0, 1, 1]), PV(0.31, 0, -0.04, [0, 1, 1])], anchor: 'pelvis' } },
		{ id: 'strapham', name: 'Strap hamstring stretch', base: 'back', kind: 'stretch', hold: 60, breath: [3, 5], props: ['strap'], yaw: -15, pitch: 14,
			cue: 'on the back, one leg long on the floor; the other straight up, a towel round the foot, the hands drawing it in',
			k0: { pelvis: -90, hip: [Lg(0, 6), Lg(62, 6)], knee: [3, 0], foot: [72, 150], hand: two(C(0.36, 0.0, 0.06, [0, -1, 0.6])), anchor: 'pelvis' },
			k1: { pelvis: -90, hip: [Lg(0, 6), Lg(86, 6)], knee: [3, 0], foot: [72, 176], hand: two(C(0.36, 0.0, 0.06, [0, -1, 0.6])), anchor: 'pelvis' } },
		{ id: 'standfold', name: 'Standing forward fold', kind: 'stretch', hold: 60, breath: [3, 5], yaw: 25,
			cue: 'feet hip-width, knees soft; the hips hinge until the chest hangs over the thighs, head and arms heavy',
			k0: { pelvis: 70, spine: 8, chest: 6, neck: 10, hip: two(Lg(70)), knee: [12, 12], hand: two(H(0.05, -0.5, 0.06)) },
			k1: { pelvis: 100, spine: 12, chest: 8, neck: 14, hip: two(Lg(100)), knee: [15, 15], hand: two(H(0.08, -0.5, 0.06)) } },
		{ id: 'quad', name: 'Standing quad stretch', kind: 'stretch', hold: 45, breath: [3, 5], props: ['wall'], yaw: 15,
			cue: 'standing tall on one leg, a hand on the wall; the other heel drawn to the seat, knees side by side, hips pressed forward',
			k0: { hip: [Lg(0, 4), Lg(-2, 4)], knee: [3, 120], foot: [0, 60], hand: [C(0.45, 0.22, 0.2, [-0.5, -0.6, 0.6]), H(-0.12, -0.5, 0.1, [1, 0, 0.3])], anchor: 'footL' },
			k1: { pelvis: -4, hip: [Lg(0, 4), Lg(-12, 4)], knee: [3, 135], foot: [0, 60], hand: [C(0.45, 0.22, 0.2, [-0.5, -0.6, 0.6]), H(-0.2, -0.48, 0.1, [1, 0, 0.3])], anchor: 'footL' } },
		{ id: 'calfbent', name: 'Bent-knee calf stretch', kind: 'stretch', hold: 45, breath: [3, 5], props: ['wall'], yaw: 20, plantRef: 1,
			cue: 'hands on the wall, feet a short step apart, both heels down; bend the rear knee and sink until the low calf pulls',
			k0: { pelvis: 4, hip: [Lg(6), Lg(24)], knee: [24, 28], hand: two(PL(0.38, 1.25, 0, [-0.3, -1, 0.5], [0, 1, 0])), anchor: 'footR' },
			k1: { pelvis: 8, spine: -2, hip: [Lg(12), Lg(38)], knee: [40, 49], hand: two(PL(0.38, 1.25, 0, [-0.3, -1, 0.5], [0, 1, 0])), anchor: 'footR' } },
		{ id: 'butterfly', name: 'Butterfly', base: 'sit', kind: 'stretch', hold: 60, breath: [3, 5], yaw: 70, pitch: 12,
			cue: 'seated, the soles of the feet together and the knees falling out; hands round the feet, the chest leaning forward from the hips',
			k0: { pelvis: 0, hip: two(Lg(131, 54, 47)), knee: [135, 135], foot: [18, 18], hand: two(H(0.33, -0.42, -0.1)), anchor: 'pelvis' },
			k1: { pelvis: 18, spine: 14, chest: 10, neck: 4, hip: two(Lg(136, 58, 61)), knee: [132, 132], foot: [18, 18], hand: two(H(0.2, -0.4, -0.1)), anchor: 'pelvis' } },
		{ id: 'diamond', name: 'Diamond', base: 'sit', kind: 'stretch', hold: 60, breath: [3, 5], yaw: 70, pitch: 20,
			cue: 'seated, the soles together but the feet slid well out in front, the legs a wide diamond; the back rounds forward over the feet',
			k0: { pelvis: 2, spine: 6, hip: two(Lg(120, 41, 54)), knee: [101, 101], foot: [8, 8], hand: two(H(0.4, -0.36, -0.08)), anchor: 'pelvis' },
			k1: { pelvis: 16, spine: 28, chest: 18, neck: 14, hip: two(Lg(129, 42, 60)), knee: [98, 98], foot: [8, 8], hand: two(H(0.3, -0.26, -0.06)), anchor: 'pelvis' } },
		{ id: 'frog', name: 'Frog', base: 'floor', kind: 'stretch', hold: 60, breath: [3, 5], yaw: 100, pitch: 46, plantRef: 1,
			cue: 'on the forearms, the knees wide apart and in line with the hips, the shins out to the sides; the hips ease back toward the heels',
			k0: X(FOURS, { pelvis: 100, chest: 6, neck: -10, hip: two(Lg(98, 42, 0)), knee: [90, 90], foot: [190, 190], hand: two(PL(0.27, 0.03, -0.02, [-0.3, -1, 0.3])) }),
			k1: X(FOURS, { pelvis: 98, chest: 6, neck: -10, hip: two(Lg(116, 50, 0)), knee: [90, 90], foot: [190, 190], hand: two(PL(0.27, 0.03, -0.02, [-0.3, -1, 0.3])) }) },
		{ id: 'neck', name: 'Neck stretch', base: 'bench', kind: 'stretch', hold: 30, breath: [3, 5], props: ['bench'], yaw: 8,
			cue: 'sitting tall, hands resting on the back of the head; the chin drops toward the chest and the hands only add their weight',
			k0: X(SEAT, { neck: 15, head: 10, hand: two(C(-0.04, 0.42, 0.12, [0, 1, 1])) }),
			k1: X(SEAT, { neck: 30, head: 20, hand: two(C(0.06, 0.34, 0.12, [0, 1, 1])) }) },
		{ id: 'ninety', name: '90/90 hip stretch', base: 'sit', kind: 'stretch', hold: 45, breath: [3, 5], yaw: 20, pitch: 38,
			cue: 'seated, the front shin across the body and the back shin out to the side behind, both knees bent to 90; the chest leans over the front shin',
			k0: { pelvis: 6, hip: [Lg(96, 55, -90), Lg(96, 33, 90)], knee: [116, 115], foot: [-90, -72], hand: two(H(0.25, -0.44, 0.06)), anchor: 'pelvis' },
			k1: { pelvis: 16, spine: 14, chest: 8, hip: [Lg(106, 53, -89), Lg(106, 32, 90)], knee: [116, 113], foot: [-90, -72], hand: two(H(0.32, -0.36, 0.06)), anchor: 'pelvis' } },
		{ id: 'doorway', name: 'Doorway chest stretch', kind: 'stretch', hold: 45, breath: [3, 5], props: ['doorway'], yaw: 38, pitch: 8,
			cue: 'both forearms on the frame, elbows at shoulder height; one foot steps through and the chest goes past the hands',
			k0: { hip: [Lg(-1), Lg(31)], knee: [31, 38], hand: two(PL(0.04, 1.66, 0.27, [0, -1, 0.6], [0, 1, 0])), anchor: 'footR' },
			k1: { pelvis: 4, chest: -6, hip: [Lg(-8), Lg(38)], knee: [30, 58], foot: [-14, 0], hand: two(PL(0.04, 1.66, 0.27, [0, -1, 0.6], [0, 1, 0])), anchor: 'footR' } },
		// the moving stretch
		{ id: 'switch9090', name: '90/90 Switches', base: 'sit', kind: 'rep', tempo: [2, 1, 2, 0], labels: ['Knees over', 'Settle', 'Knees up', 'Change'], ecc: false, alt: true, yaw: 35, pitch: 26, free: [0, 1], swing: { leg: 'both', knee: 10, hip: 24 },
			cue: 'seated, leaning back on the hands, feet wide; both knees drop to one side until each is bent to 90 on the floor, then come up and over to the other',
			k0: { pelvis: -30, hip: two(Lg(121, 17, -14)), knee: [117, 117], hand: two(PL(-0.14, 0.035, 0.06, [-1, 0, 0.5])), foot: [0, 0], anchor: 'pelvis' },
			k1: { pelvis: -28, hip: [Lg(58, 12, -87), Lg(57, 41, 91)], knee: [96, 90], hand: two(PL(-0.14, 0.035, 0.06, [-1, 0, 0.5])), foot: [-36, -32], anchor: 'pelvis' } },
		{ id: 'dogcobra', name: 'Down Dog to Cobra', base: 'floor', kind: 'rep', tempo: [3, 1, 3, 1], labels: ['Roll forward', 'Open', 'Hips back', 'Long'], ecc: true, plantRef: 1, free: [0, 1],
			cue: 'from downward dog the hips swing low and forward over planted hands until the chest is up and the front of the body is long; then back',
			k0: { pelvis: 142, hip: two(Lg(101)), knee: [0, 0], foot: [-20, -20], hand: two(PL(-0.05, 0.035, 0.01, [-0.3, 0.3, 1])), anchor: 'toes' },
			k1: { pelvis: 62, spine: -16, chest: -12, neck: -12, hip: two(Lg(-23)), knee: [0, 0], foot: [-80, -80], hand: two(PL(-0.05, 0.035, 0.01, [-1, 0, 0.3])), anchor: 'toes' } },
		{ id: 'lizard', name: 'Lizard Pose', base: 'kneel', kind: 'stretch', hold: 45, breath: [3, 5], yaw: 30, pitch: 12,
			cue: 'a long low lunge, back knee down, both hands on the mat inside the front foot; the hips sink forward and the chest comes low',
			k0: { pelvis: 38, spine: 18, chest: 12, neck: -24, head: -10, hip: [Lg(0, 2, -2), Lg(144, 33, 2)], knee: [54, 98], foot: [198, 0], hand: two(PL(0.0, 0.035, -0.04, [-0.8, 0, 0.6])), anchor: 'footR' },
			k1: { pelvis: 36, spine: 22, chest: 16, neck: -26, head: -10, hip: [Lg(-15, 2, -1), Lg(152, 38, -1)], knee: [38, 105], foot: [198, 0], hand: two(PL(0.0, 0.035, -0.04, [-0.8, 0, 0.6])), anchor: 'footR' } },
		{ id: 'deepsquat', name: 'Deep Squat Hold', kind: 'stretch', hold: 45, breath: [3, 5], yaw: 35, pitch: 8,
			cue: 'the bottom of a squat, heels down, the elbows inside the knees and the palms together, pressing the knees out',
			k0: { pelvis: 22, spine: 8, chest: 2, neck: -10, hip: two(Lg(127, 34, -14)), knee: [139, 139], hand: two(C(0.23, 0.18, 0.018, [0, -1, 1], [0.35, 1, 0])) },
			k1: { pelvis: 22, spine: 8, chest: 2, neck: -10, hip: two(Lg(141, 32, -23)), knee: [146, 146], hand: two(C(0.23, 0.18, 0.018, [0, -1, 1], [0.35, 1, 0])) } },
		{ id: 'squattwist', name: 'Deep Squat Twist', kind: 'rep', tempo: [2, 2, 2, 0], labels: ['Reach up', 'Hold', 'Lower', 'Change'], ecc: false, alt: true, yaw: 60, pitch: 14,
			cue: 'staying at the bottom of the squat, one hand on the floor; the chest turns and the other arm reaches to the ceiling',
			k0: { pelvis: 32, spine: 24, chest: 14, neck: -18, hip: two(Lg(148, 32, -19)), knee: [143, 143], hand: two(PL(0.04, 0.05, -0.08, [-1, 0, 0.3])) },
			k1: { pelvis: 32, spine: 24, chest: 14, twist: -45, neck: -10, hip: two(Lg(148, 32, -19)), knee: [143, 143], hand: [PL(0.04, 0.05, -0.08, [-1, 0, 0.3]), C(0, 0.24, 0.72, [0, 1, 0])] } },
		{ id: 'sideshift', name: 'Side Lunge Shift', kind: 'rep', tempo: [2, 1, 2, 1], labels: ['Shift', 'Sit', 'Shift', 'Sit'], ecc: true, yaw: 85, pitch: 10,
			cue: 'front view: feet very wide, sitting low into one leg with the other straight, then across to the other side',
			k0: { pelvis: 34, spine: -4, neck: -14, hip: [Lg(52, 60, 0), Lg(120, 36, -12)], knee: [4, 112], hand: two(C(0.24, 0.06, 0.02, [-0.2, -1, 0.9])) },
			k1: { pelvis: 34, spine: -4, neck: -14, hip: [Lg(120, 36, -12), Lg(52, 60, 0)], knee: [112, 4], hand: two(C(0.24, 0.06, 0.02, [-0.2, -1, 0.9])) } },
		{ id: 'crabreach', name: 'Crab Reach', base: 'sit', kind: 'rep', tempo: [2, 1, 2, 0], labels: ['Lift', 'Reach', 'Lower', 'Change'], ecc: false, alt: true, yaw: 20, pitch: 14, plantRef: 0.5,
			cue: 'hands behind, feet flat, belly to the ceiling; the hips lift level and one arm reaches up and over the head',
			k0: { pelvis: -44, neck: 14, hip: two(Lg(80, 7, -3)), knee: [115, 115], hand: two(PL(0, 0.035, 0.03, [1, 0, 0.3])), anchor: 'feet' },
			k1: { pelvis: -84, neck: -6, hip: two(Lg(5, 6)), knee: [90, 90], hand: [PL(0, 0.035, 0.03, [1, 0, 0.3]), C(-0.05, 0.72, 0.1, [0, 0, 1])], anchor: 'feet' } }
	]],
	['Warm-up', [
		{ id: 'catcow', name: 'Cat–Cow', base: 'floor', plantRef: 0.5, kind: 'rep', tempo: [2, 0, 2, 0], labels: ['Arch', '—', 'Round', '—'], ecc: true, free: [0, 1],
			cue: 'on all fours: the spine rounds to the ceiling with the chin tucked, then dips with the chest forward and the eyes up',
			k0: X(FOURS, { pelvis: 98, spine: -20, chest: -14, neck: -26, hip: two(Lg(98)) }),
			k1: X(FOURS, { pelvis: 62, spine: 26, chest: 22, neck: 22, hip: two(Lg(62)) }) },
		{ id: 'sunsal', name: 'Sun Salutation A', aliases: ['Sun Salutation B'], kind: 'rep', tempo: [3, 1, 3, 1], labels: ['Fold', 'Hang', 'Rise', 'Reach'], ecc: true,
			cue: 'arms up tall, then a long fold from the hips with the hands to the floor, and back up — the opening and the end of the round',
			k0: { pelvis: -3, spine: -3, chest: -4, neck: -6, hand: two(UP) },
			k1: { pelvis: 88, spine: 30, chest: 18, neck: 14, hip: two(Lg(98)), knee: [20, 20], hand: two(H(-0.02, -0.52, 0.0)) } },
		{ id: 'walk', loco: { speed: 1.25, period: 1.0, duty: 0.62, lift: 0.07, bob: 0.02, lean: 3, arm: 'hang', armAmp: 0.17, width: 0.11, cycles: 4, hipH: 0.99 }, name: 'Walk', aliases: ['Easy start'], kind: 'rep', tempo: [0.55, 0, 0.55, 0], labels: ['Step', '—', 'Step', '—'], ecc: true, gait: [30, 12],
			cue: 'a walk, nothing more: heel to toe, arms easy, the heart rate coming down',
			k0: { chest: 2 } },
		{ id: 'march', loco: { speed: 0, period: 1.1, duty: 0.6, lift: 0.4, kneeFwd: 0.14, bob: 0.012, lean: 0, arm: 'hang', armAmp: 0.2, width: 0.12, cycles: 4, hipH: 0.99 }, name: 'March in place', kind: 'rep', tempo: [0.5, 0, 0.5, 0], labels: ['Knee up', '—', 'Down', '—'], ecc: false, alt: true,
			cue: 'knees to hip height, one at a time, the opposite arm swinging — a jog that goes nowhere',
			k0: { chest: 2 } },
		{ id: 'armcircles', name: 'Arm circles', kind: 'rep', tempo: [1, 0, 1, 0], labels: ['Up', '—', 'Down', '—'], ecc: false, yaw: 78,
			cue: 'front view: straight arms sweep from the sides to overhead and back, small circles growing to big ones',
			k0: { hip: two(Lg(0, 8)), hand: two(H(0, -0.5, 0.14, [0, 0, 1], null)) },
			k1: { hip: two(Lg(0, 8)), hand: two(C(0, 0.72, 0.28, [0, 0, 1], null, 'side')) } }
	]],
	['Run', [
		{ id: 'jog', loco: { period: 0.7, lean: 7, bob: 0.035, hipH: 0.97, width: 0.09, arm: 'run', armAmp: 0.17, cycles: 6, paths: [
				{ keys: [[0, 0.12, 0, 0, -4, 'TD'], [0.36, -0.40, 0, 0, -52, 'LO'], [0.48, -0.38, 0, 0.2, -62], [0.62, -0.12, 0, 0.36, -36], [0.78, 0.22, 0, 0.26, -2], [0.92, 0.24, 0, 0.08, 4]] },
				{ off: 0.5, keys: [[0, 0.12, 0, 0, -4, 'TD'], [0.36, -0.40, 0, 0, -52, 'LO'], [0.48, -0.38, 0, 0.2, -62], [0.62, -0.12, 0, 0.36, -36], [0.78, 0.22, 0, 0.26, -2], [0.92, 0.24, 0, 0.08, 4]] }] }, name: 'Easy jog', aliases: ['Easy run'], kind: 'rep', tempo: [0.34, 0, 0.34, 0], labels: ['Stride', '—', 'Stride', '—'], ecc: true, gait: [45, 20],
			cue: 'a conversational pace: light on the feet, elbows at ninety, the shoulders quiet — one rep is one stride',
			k0: { chest: 2, hand: RUNARMS } },
		{ id: 'highknees', loco: { period: 0.56, lean: -1, bob: 0.025, hipH: 0.99, width: 0.1, arm: 'run', armAmp: 0.24, cycles: 7, paths: [
				{ keys: [[0, 0.04, 0, 0, -20, 'TD'], [0.32, -0.16, 0, 0, -20, 'LO'], [0.45, -0.02, 0, 0.22, -35], [0.62, 0.3, 0, 0.46, -45], [0.8, 0.22, 0, 0.24, -30], [0.93, 0.08, 0, 0.05, -22]] },
				{ off: 0.5, keys: [[0, 0.04, 0, 0, -20, 'TD'], [0.32, -0.16, 0, 0, -20, 'LO'], [0.45, -0.02, 0, 0.22, -35], [0.62, 0.3, 0, 0.46, -45], [0.8, 0.22, 0, 0.24, -30], [0.93, 0.08, 0, 0.05, -22]] }] }, name: 'High knees', kind: 'rep', tempo: [0.3, 0, 0.3, 0], labels: ['Drive', '—', 'Down', '—'], ecc: false, alt: true,
			cue: 'travelling forward on the toes; each knee drives to hip height while the arms pump',
			k0: { chest: 2, hand: RUNARMS } },
		{ id: 'carioca', yaw: 45, pitch: 12, loco: { period: 1.2, absZ: true, width: 0.12, lean: 4, bob: 0.025, hipH: 0.93, arm: 'T', cycles: 3, yawFrom: 1, yawK: 210, yawMax: 40, paths: [
				{ pole: [1, 0.3, -0.3], keys: [[0, 0, -0.28, 0, -8, 'TD'], [0.3, 0, 0.2, 0, -8, 'LO'], [0.4, 0, -0.04, 0.08, -12], [0.5, 0, -0.28, 0, -8, 'TD'], [0.8, 0, 0.2, 0, -8, 'LO'], [0.9, 0, -0.04, 0.08, -12]] },
				{ pole: [1, 0.45, -0.35], keys: [[0.05, -0.1, 0.28, 0, -8, 'LO'], [0.12, 0.04, 0.2, 0.3, -32], [0.17, 0.32, 0.02, 0.5, -45], [0.22, 0.22, -0.14, 0.15, -20], [0.25, 0.16, -0.2, 0, -8, 'TD'], [0.55, 0.16, 0.28, 0, -8, 'LO'], [0.65, -0.14, 0.04, 0.08, -12], [0.75, -0.1, -0.2, 0, -8, 'TD']] }] }, name: 'Carioca', kind: 'rep', tempo: [0.4, 0, 0.4, 0], labels: ['Cross front', '—', 'Cross behind', '—'], ecc: false,
			cue: 'moving sideways fast: the trailing knee drives high and across in front, then crosses behind; hips turn, shoulders stay square',
			k0: { hip: two(Lg(0, 4)), hand: two(TARM) } },
		{ id: 'legswing', name: 'Leg swings', kind: 'rep', tempo: [0.6, 0, 0.6, 0], labels: ['Forward', '—', 'Back', '—'], ecc: false, props: ['postL'],
			cue: 'hand on the wall; the straight leg swings from behind to in front, torso quiet',
			k0: { pelvis: 10, spine: -6, chest: -4, hip: [Lg(10, 4, 4), Lg(-20)], knee: [3, 4], foot: [0, -45], hand: [C(0.2, 0.1, 0.34, [-0.5, -0.6, 0.6]), HANG], anchor: 'footL' },
			k1: { hip: [Lg(0, 4, 4), Lg(60)], knee: [3, 5], foot: [0, 20], hand: [C(0.2, 0.1, 0.34, [-0.5, -0.6, 0.6]), HANG], anchor: 'footL' } },
		{ id: 'askip', loco: { speed: 1.2, period: 0.8, duty: 0.45, lift: 0.48, kneeFwd: 0.2, bob: 0.06, run: true, toes: true, lean: 4, arm: 'run', armAmp: 0.18, width: 0.11, cycles: 5, hipH: 0.97 }, name: 'A-skips', kind: 'rep', tempo: [0.32, 0, 0.32, 0], labels: ['Skip', '—', 'Land', '—'], ecc: false, alt: true,
			cue: 'a skip with a knee drive: the whole body hops off the toes as the knee comes up',
			k0: { chest: 2, hand: RUNARMS } },
		{ id: 'walklunge', name: 'Walking lunges', aliases: ['Lunges'], kind: 'rep', tempo: [1, 0, 1, 0], labels: ['Lunge', 'Bottom', 'Rise', 'Top'], ecc: true, alt: true, yaw: 25, swing: { leg: 0, knee: 40, hip: 18 },
			cue: 'a long stride; the rear knee drops toward the floor under the hip, front shin vertical',
			k0: { chest: 2, hip: two(Lg(0, 4, 4)), knee: [3, 3], anchor: 'footR' },
			k1: { pelvis: 4, neck: -4, hip: [Lg(1, 4, 2), Lg(92, 3, -2)], knee: [100, 90], foot: [-76, 0], hand: two(H(0.08, -0.48, 0.06)), anchor: 'footR' } }
	]],
	['Yoga', [
		{ id: 'lowlunge', name: 'Low Lunge', base: 'kneel', kind: 'stretch', hold: 60, breath: [3, 5],
			cue: 'back knee down, shin along the mat; front knee over the ankle; torso tall, arms up',
			k0: { pelvis: 7, spine: -6, chest: -5, neck: -4, hip: [Lg(-11), Lg(102)], knee: [72, 105], foot: [198, 0], hand: two(UP), anchor: 'footR' },
			k1: { pelvis: 14, spine: -14, chest: -12, neck: -8, hip: [Lg(-22), Lg(111)], knee: [54, 125], foot: [198, 0], hand: two(UP), anchor: 'footR' } },
		{ id: 'halfsplit', name: 'Half Splits', base: 'kneel', kind: 'stretch', hold: 60, breath: [3, 5],
			cue: 'hips back over the rear knee, front leg straight with the toes up, hinge from the hip',
			k0: { pelvis: 14, spine: 4, hip: [Lg(14), Lg(74)], knee: [90, 0], foot: [198, 40], hand: two(H(0.15, -0.52, 0.12)), anchor: 'kneeL' },
			k1: { pelvis: 32, spine: 18, chest: 10, neck: -4, hip: [Lg(32), Lg(92)], knee: [90, 0], foot: [198, 48], hand: two(H(0.15, -0.52, 0.12)), anchor: 'kneeL' } },
		{ id: 'chair', name: 'Chair Pose', kind: 'hold', hold: 30, breath: [2, 3],
			cue: 'a squat you hold: knees over the ankles, arms in line with the torso',
			k0: { pelvis: 18, hip: two(Lg(58, 6, 4)), knee: [55, 55], hand: two(UP) },
			k1: { pelvis: 32, spine: -4, hip: two(Lg(92, 6, 4)), knee: [95, 95], hand: two(UP) } },
		{ id: 'warrior2', name: 'Warrior II', kind: 'hold', hold: 30, breath: [2, 3], yaw: 74,
			cue: 'front view: a wide stance, the front knee bent over its ankle, the back leg straight, arms out in a T',
			k0: { yaw: -28, twist: 28, hip: [Lg(-34, 42, 43), Lg(70, 45, 11)], knee: [1, 73], hand: two(TARM) },
			k1: { yaw: -28, twist: 28, hip: [Lg(-36, 50, 44), Lg(87, 46, -2)], knee: [8, 82], hand: two(TARM) } },
		{ id: 'pigeon', name: 'Pigeon', base: 'floor', kind: 'stretch', hold: 60, breath: [3, 5], yaw: 130, pitch: 20, free: [0, 1],
			cue: 'the front shin folded across the mat, the back leg long behind; hands down, and the chest sinks forward over the shin',
			k0: { pelvis: 52, spine: -22, chest: -16, neck: -6, hip: [Lg(-26, 2, 0), Lg(132, 25, 85)], knee: [12, 127], foot: [198, -110], hand: two(PL(0.16, 0.035, 0.04, [-1, 0, 0.6])), anchor: 'pelvis' },
			k1: { pelvis: 58, spine: 0, chest: 4, neck: -8, hip: [Lg(-20, 2, 0), Lg(138, 26, 85)], knee: [15, 127], foot: [198, -110], hand: two(PL(0.16, 0.035, 0.04, [-1, 0, 0.6])), anchor: 'pelvis' } },
		{ id: 'bridgepose', name: 'Bridge', base: 'back', lock: [true, true], kind: 'hold', hold: 30, breath: [2, 3], pitch: 14,
			cue: 'shoulders down, feet flat and close, hips up until hip and knee are in line, arms on the mat',
			k0: X(BACK, { pelvis: -104, neck: 8, hip: two(Lg(12, 6)), knee: [108, 108], anchor: 'shoulders', ground: 'torso' }), k1: X(BACK, { pelvis: -115, neck: 14, hip: two(Lg(0, 6)), knee: [118, 118], anchor: 'shoulders', ground: 'torso' }) },
		{ id: 'seatedfold', name: 'Seated Forward Fold', base: 'sit', kind: 'stretch', hold: 60, breath: [3, 5], pitch: 12,
			cue: 'legs long, toes up, hinge forward with the hands to the shins. Bend the knees if the back rounds',
			k0: { pelvis: 0, spine: 4, hip: two(Lg(90, 3)), knee: [5, 5], foot: [84, 84], hand: two(H(0.38, -0.33, 0.02, [-0.4, 0, 1])), anchor: 'pelvis' },
			k1: { pelvis: 11, spine: 40, chest: 24, neck: 8, hip: two(Lg(104, 3)), knee: [11, 11], foot: [82, 82], hand: two(H(0.42, -0.2, 0.02, [-0.4, 0, 1])), anchor: 'pelvis' } },
		{ id: 'supinetwist', name: 'Supine Twist', base: 'back', kind: 'stretch', hold: 60, breath: [3, 5], yaw: 12, pitch: 60, free: [0, 1], plantRef: 1,
			cue: 'on the back, arms wide, both knees dropped together to one side; the shoulders stay on the mat',
			k0: { pelvis: -90, roll: 28, twist: 26, hip: [Lg(84, -16, 4), Lg(84, 18, -2)], knee: [86, 86], foot: [53, 54], hand: WIDE, anchor: 'pelvis' },
			k1: { pelvis: -90, roll: 58, twist: 45, hip: [Lg(86, -28, -3), Lg(86, 30, 7)], knee: [82, 82], foot: [81, 136], hand: WIDE, anchor: 'pelvis' } },
		{ id: 'downdog', name: 'Downward Dog', base: 'floor', kind: 'hold', hold: 30, breath: [2, 3],
			cue: 'hands and feet down, hips the apex, head between the arms',
			k0: { pelvis: 126, hip: two(Lg(92)), knee: [14, 14], foot: [-14, -14], hand: two(PL(0.37, 0.035, -0.01, [-0.3, 0.3, 1])), anchor: 'toes' },
			k1: { pelvis: 134, hip: two(Lg(98)), knee: [4, 4], foot: [-12, -12], hand: two(PL(0.37, 0.035, -0.01, [-0.3, 0.3, 1])), anchor: 'toes' } },
		{ id: 'puppy', name: 'Puppy Pose', base: 'floor', kind: 'stretch', hold: 60, breath: [3, 5],
			cue: 'hips stacked over the knees, chest and arms down the mat, forehead down',
			k0: X(FOURS, { pelvis: 104, neck: 6, hip: two(Lg(104)), hand: two(PL(0.41, 0.03, 0, [1, 0.5, 0.3])) }),
			k1: X(FOURS, { pelvis: 126, chest: -8, neck: 8, hip: two(Lg(126)), hand: two(PL(0.41, 0.03, 0, [1, 0.5, 0.3])) }) },
		{ id: 'thread', name: 'Thread the Needle', base: 'floor', kind: 'stretch', hold: 60, breath: [3, 5], yaw: 35, pitch: 30, plantRef: 1,
			cue: 'from all fours, one arm slides under the chest and out the other side until that shoulder rests on the mat; the hips stay over the knees',
			k0: X(FOURS, { pelvis: 86, twist: -12, hip: two(Lg(86)), hand: [PL(-0.05, 0.05, -0.3, [0, 0, 1], [0, 0, 1]), PL(0.29, 0.03, 0.02, [0.2, 0.2, 1])] }),
			k1: X(FOURS, { pelvis: 126, twist: -45, chest: 6, neck: 4, hip: two(Lg(122)), hand: [PL(0.02, 0.05, -0.58, [0, 0, 1], [0, 0, 1]), PL(0.29, 0.03, 0.02, [0.2, 0.2, 1])] }) },
		{ id: 'sphinx', name: 'Sphinx', base: 'prone', kind: 'stretch', hold: 60, breath: [3, 5], yaw: 24, pitch: 14, plantRef: 1,
			cue: 'prone on the forearms, elbows under the shoulders, chest lifted, legs long',
			k0: { pelvis: 80, spine: -4, hip: two(Lg(-5)), knee: [5, 5], foot: [198, 198], hand: two(PL(0.27, 0.03, -0.03, [-0.2, -1, 0.2])), anchor: 'pelvis' },
			k1: { pelvis: 74, spine: -20, chest: -14, neck: -2, hip: two(Lg(-11)), knee: [5, 5], foot: [198, 198], hand: two(PL(0.27, 0.03, -0.03, [-0.2, -1, 0.2])), anchor: 'pelvis' } },
		{ id: 'cowface', name: 'Cow-Face Arms', kind: 'stretch', hold: 45, breath: [3, 5], yaw: -102,
			cue: 'seen from behind: one hand reaches down between the shoulder blades from above, the other comes up the spine from below',
			k0: { hand: [C(-0.16, 0.0, 0.05, [0, -1, 0.4]), C(-0.14, 0.48, 0.04, [0, 1, 0.5])] },
			k1: { hand: [C(-0.17, 0.08, 0.02, [0, -1, 0.5]), C(-0.17, 0.34, 0.02, [0, 1, 0.4])] } },
		{ id: 'childreach', name: 'Child’s Pose, side reach', base: 'heels', kind: 'stretch', hold: 60, breath: [3, 5], yaw: 74, pitch: 50,
			cue: 'hips on the heels, forehead down, both arms walked to one side',
			k0: { pelvis: 74, spine: 28, chest: 14, neck: 6, hip: two(Lg(136, 10)), knee: [152, 152], foot: [198, 198], hand: two(PL(0.46, 0.03, 0, [0, 0.2, 1])), anchor: 'knees' },
			k1: { pelvis: 76, spine: 28, chest: 14, neck: 6, yaw: -24, hip: two(Lg(138, 10)), knee: [152, 152], foot: [198, 198], hand: [PL(0.3, 0.03, -0.55, [0, 0.2, 1]), PL(0.16, 0.03, 0.44, [0, 0.2, 1])], anchor: 'knees' } },
		{ id: 'savasana', name: 'Savasana', base: 'back', kind: 'hold', hold: 300, breath: [3, 5], yaw: 20, pitch: 26,
			cue: 'flat on the back, toes up, arms by the sides',
			k0: { pelvis: -90, hip: two(Lg(0, 8, 6)), knee: [0, 0], foot: [75, 75], hand: two(PL(0.5, 0.035, 0.16, [0, 0, 1])), anchor: 'pelvis' },
			k1: { pelvis: -90, hip: two(Lg(0, 8, 6)), knee: [0, 0], foot: [75, 75], hand: two(PL(0.5, 0.035, 0.16, [0, 0, 1])), anchor: 'pelvis' } }
	]],
	['Bodyweight', [
		{ id: 'pushup', name: 'Push-up', aliases: ['Push-ups', 'Wide Grip Push-ups', 'Close Grip Push-ups', 'Push-ups to Failure'], base: 'floor', kind: 'rep', tempo: [2, 0, 1, 0], labels: ['Lower', 'Bottom', 'Press', 'Top'], ecc: true, plantRef: 0,
			cue: 'hands under the shoulders, one line from ear to heel; the chest drops to a fist off the floor and presses back',
			k0: { pelvis: 73, chest: -2, neck: -4, head: 4, hip: two(Lg(0, 3)), knee: [0, 0], foot: [-75, -75], hand: two(PL(0.03, 0.035, 0.025, [-0.7, 0, 0.7])), anchor: 'toes' },
			k1: { pelvis: 85, chest: -2, neck: -4, head: 4, hip: two(Lg(0, 3)), knee: [0, 0], foot: [-75, -75], hand: two(PL(0.03, 0.035, 0.025, [-0.7, 0, 0.7])), anchor: 'toes' } },
		{ id: 'splitsquat', name: 'Split Squat', aliases: ['Split Squats'], kind: 'rep', tempo: [2, 0, 1, 0], labels: ['Lower', 'Bottom', 'Drive', 'Top'], ecc: true, yaw: 25,
			cue: 'a long stance, the rear heel up; the hips drop straight down until the rear knee is a fist off the floor',
			k0: { pelvis: 3, hip: [Lg(-5, 3, 1), Lg(46, 3, -1)], knee: [56, 26], foot: [-62, 0], hand: two(HANG), anchor: 'footR' },
			k1: { pelvis: 4, hip: [Lg(1, 4, 2), Lg(92, 3, -2)], knee: [100, 90], foot: [-76, 0], hand: two(H(0.08, -0.5, 0.06)), anchor: 'footR' } },
		{ id: 'steplunge', name: 'Step-up', kind: 'rep', tempo: [1, 0, 2, 0], labels: ['Step up', 'Top', 'Step down', 'Floor'], ecc: false, props: ['step'], yaw: 20, swing: { leg: 0, knee: 45, hip: 25 },
			cue: 'one foot flat on the step; the whole body rises onto it and the trailing foot lands beside',
			k0: { pelvis: 8, hip: [Lg(0, 4, 4), Lg(62)], knee: [3, 78], hand: two(HANG), anchor: 'footR' },
			k1: { pelvis: 2, lift: 0.25, hip: [Lg(0, 4, 4), Lg(0, 4, 4)], knee: [3, 3], hand: two(HANG), anchor: 'footR' } },
		{ id: 'slrdl', name: 'Single-leg RDL Reach', kind: 'rep', tempo: [2, 1, 2, 0], labels: ['Hinge', 'Reach', 'Stand', '—'], ecc: true,
			cue: 'balanced on one soft knee; the hips hinge back, the free leg reaches behind and the hand toward the floor',
			k0: { chest: 2, hip: two(Lg(0, 4, 4)), knee: [3, 3], anchor: 'footL' },
			k1: { pelvis: 80, spine: 4, chest: 2, neck: -10, hip: [Lg(85, 4, 4), Lg(0)], knee: [15, 0], foot: [0, -70], hand: [HANG, H(0.06, -0.52, 0)], anchor: 'footL' } },
		{ id: 'hipbridge', name: 'Single-leg Hip Bridge', base: 'back', lock: [true, false], kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Drive', 'Squeeze', 'Lower', 'Floor'], ecc: false, pitch: 16,
			cue: 'one foot flat, the other leg held long; the hips drive up until hip and knee are in line',
			k0: X(BACK, { hip: [Lg(45, 6), Lg(60, 6)], knee: [90, 0], anchor: 'shoulders', ground: 'torso' }),
			k1: X(BACK, { pelvis: -115, hip: [Lg(0, 6), Lg(4, 6)], knee: [118, 0], anchor: 'shoulders', ground: 'torso' }) },
		{ id: 'bearcrawl', name: 'Bear Crawl', base: 'floor', free: [1], kind: 'rep', tempo: [0.6, 0, 0.6, 0], labels: ['Step', '—', 'Step', '—'], ecc: false, alt: true,
			cue: 'hands under the shoulders, knees an inch off the floor; opposite hand and foot step together',
			k0: { pelvis: 88, head: 8, hip: two(Lg(88, 6)), knee: [85, 85], foot: [-75, -75], hand: two(PLANT0), anchor: 'toes' },
			k1: { pelvis: 88, head: 8, hip: [Lg(88, 6), Lg(108, 6)], knee: [85, 105], foot: [-75, -75], hand: [PL(0.15, 0.035, -0.015, [-1, 0, 0.3]), PLANT0], anchor: 'toes' } },
		{ id: 'supermanhold', name: 'Superman Hold', aliases: ['Superman'], base: 'prone', kind: 'hold', hold: 30, breath: [2, 3], pitch: 14,
			cue: 'prone: arms and legs lifted off the floor, chin down',
			k0: { pelvis: 86, hip: two(Lg(-8)), knee: [0, 0], foot: [198, 198], hand: two(C(-0.06, 0.72, 0.12, [0, 0, 1])), anchor: 'pelvis' },
			k1: { pelvis: 80, chest: -4, hip: two(Lg(-16)), knee: [0, 0], foot: [198, 198], hand: two(C(-0.1, 0.72, 0.12, [0, 0, 1])), anchor: 'pelvis' } },
		{ id: 'hollow', name: 'Hollow Hold', base: 'back', kind: 'hold', hold: 30, breath: [2, 3], pitch: 16,
			cue: 'on the back, low back pressed down; shoulders and straight legs held off the floor, arms overhead',
			k0: { pelvis: -80, hip: two(Lg(30)), knee: [0, 0], foot: [36, 36], hand: two(C(0.08, 0.7, 0.12, [0, 0, 1])), anchor: 'pelvis' },
			k1: { pelvis: -74, hip: two(Lg(36)), knee: [0, 0], foot: [36, 36], hand: two(C(0.12, 0.7, 0.12, [0, 0, 1])), anchor: 'pelvis' } },
		{ id: 'reversecrunch', name: 'Reverse Crunch', base: 'back', kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Curl', 'Hold', 'Lower', '—'], ecc: false, pitch: 16,
			cue: 'on the back, knees at ninety; the hips curl up off the floor and lower slowly, the low back kept down',
			k0: { pelvis: -90, hip: two(Lg(90, 6)), knee: [90, 90], foot: [55, 55], hand: two(ARMS_SIDE), anchor: 'pelvis' },
			k1: { pelvis: -118, spine: 28, hip: two(Lg(84, 6)), knee: [95, 95], foot: [72, 72], hand: two(ARMS_SIDE), anchor: 'pelvis' } }
	]],
	['Floor cards', [
		{ id: 'squat', name: 'Squats', aliases: ['Bodyweight Squat', 'Bodyweight squats'], kind: 'rep', tempo: [2, 0, 1, 0], labels: ['Lower', 'Bottom', 'Stand', 'Top'], ecc: true,
			cue: 'feet flat; the hips sit back and down past the knees while both arms reach straight forward',
			k0: { neck: -2, hip: two(Lg(4, 8, 24)), knee: [4, 4], hand: two(HANG) },
			k1: { pelvis: 32, spine: -2, neck: -14, head: -4, hip: two(Lg(114, 26, 2)), knee: [117, 117], hand: two(H(0.61, 0.02, -0.02, [0, -1, 0.2])) } },
		{ id: 'pikepush', name: 'Pike Push-ups', base: 'floor', kind: 'rep', tempo: [2, 0, 1, 0], labels: ['Lower', 'Bottom', 'Press', 'Top'], ecc: true,
			cue: 'hips high in an upside-down V; the elbows bend and the top of the head lowers toward the floor just ahead of the hands',
			k0: { pelvis: 130, neck: 4, hip: two(Lg(95)), knee: [0, 0], foot: [-30, -30], hand: two(PL(0.12, 0.035, -0.01, [-0.7, 0.3, 0.6])), anchor: 'toes' },
			k1: { pelvis: 140, spine: 10, chest: 6, neck: 6, hip: two(Lg(98)), knee: [4, 4], foot: [-34, -34], hand: two(PL(0.12, 0.035, -0.01, [-0.7, 0.3, 0.6])), anchor: 'toes' } },
		{ id: 'pikepress', name: 'Pike Shoulder Presses', aliases: ['Shoulder Presses'], base: 'floor', kind: 'rep', tempo: [2, 0, 1, 0], labels: ['Lower', 'Bottom', 'Press', 'Top'], ecc: true, props: ['step'],
			cue: 'feet up on a chair, hips high over the shoulders; the elbows bend and the head lowers toward the floor, then presses back up',
			k0: { pelvis: 160, lift: 0.27, hip: two(Lg(105)), knee: [18, 18], foot: [-58, -58], hand: two(PL(0, 0.035, -0.01, [-0.7, 0.3, 0.6])), anchor: 'toes' },
			k1: { pelvis: 178, lift: 0.03, hip: two(Lg(109)), knee: [18, 18], foot: [-58, -58], hand: two(PL(0, 0.035, -0.01, [-0.7, 0.3, 0.6])), anchor: 'toes' } },
		{ id: 'vhold', name: 'V Hold', base: 'sit', kind: 'hold', hold: 20, breath: [2, 3], yaw: 35, pitch: 14,
			cue: 'balanced on the tailbone, legs straight and raised, torso leaning back to meet them, arms out to the sides. A breath, no pulse',
			k0: { pelvis: -40, hip: two(Lg(80, 4)), knee: [0, 0], foot: [60, 60], hand: two(C(-0.05, 0.2, 0.72, [0, 1, 0])), anchor: 'pelvis' },
			k1: { pelvis: -44, hip: two(Lg(84, 4)), knee: [0, 0], foot: [60, 60], hand: two(C(-0.08, 0.2, 0.72, [0, 1, 0])), anchor: 'pelvis' } },
		{ id: 'legraise', name: 'Leg Raises', base: 'back', kind: 'rep', tempo: [1, 0, 2, 0], labels: ['Raise', 'Top', 'Lower', 'Floor'], ecc: false, pitch: 16,
			cue: 'on the back, the low back pressed down; the straight legs rise together to vertical and lower slowly to just off the floor',
			k0: { pelvis: -90, hip: two(Lg(6, 4)), knee: [0, 0], foot: [60, 60], hand: two(ARMS_SIDE), anchor: 'pelvis' },
			k1: { pelvis: -90, hip: two(Lg(90, 4)), knee: [0, 0], foot: [140, 140], hand: two(ARMS_SIDE), anchor: 'pelvis' } },
		{ id: 'revangel', name: 'Reverse Angels', base: 'prone', kind: 'rep', tempo: [2, 1, 2, 0], labels: ['Sweep', 'Squeeze', 'Return', 'Reach'], ecc: false, yaw: -50, pitch: 20, free: [0, 1],
			cue: 'face down, chest and straight arms just off the floor; the arms sweep wide from overhead down to the hips and back',
			k0: { pelvis: 80, chest: -4, hip: two(Lg(-6)), knee: [0, 0], foot: [198, 198], hand: two(C(-0.08, 0.72, 0.14, [0, 0, 1])), anchor: 'pelvis' },
			k1: { pelvis: 80, chest: -4, hip: two(Lg(-6)), knee: [0, 0], foot: [198, 198], hand: two(C(-0.12, -0.3, 0.3, [0, 0, 1], null, 'side')), anchor: 'pelvis' } },
		{ id: 'leghold', name: 'Leg Hold', base: 'sit', kind: 'hold', hold: 20, breath: [2, 3], props: ['chairs'], yaw: 80, pitch: 10,
			cue: 'hands on two chair seats beside the hips, arms locked, shoulders down; the knees pull up and the feet stay off the floor. A breath, no pulse',
			k0: { pelvis: -6, lift: 0.34, hip: two(Lg(112, 10)), knee: [118, 118], foot: [-20, -20], hand: two(H(0, -0.55, 0.1, [-1, 0, 0], [1, -0.2, 0])), anchor: 'pelvis' },
			k1: { pelvis: -8, lift: 0.36, hip: two(Lg(118, 10)), knee: [122, 122], foot: [-20, -20], hand: two(H(0, -0.55, 0.1, [-1, 0, 0], [1, -0.2, 0])), anchor: 'pelvis' } },
		{ id: 'towelcurl', name: 'Towel Bicep Curls', kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Curl', 'Hold', 'Lower', 'Reach'], ecc: false, props: ['door'], yaw: 4, pitch: 12,
			cue: 'sitting low, feet against the door, leaning back on straight arms; the elbows bend and curl the body up toward the handle',
			k0: { pelvis: -40, hip: two(Lg(85, 10)), knee: [110, 110], foot: [0, 0], hand: two(PL(0.44, 0.85, -0.08, [0, -1, 0.3], [0, 1, 0])), anchor: 'toes' },
			k1: { pelvis: -15, hip: two(Lg(120, 10)), knee: [135, 135], foot: [0, 0], hand: two(PL(0.44, 0.85, -0.08, [0, -1, 0.3], [0, 1, 0])), anchor: 'toes' } },
		{ id: 'bodyrow', name: 'Body Rows', base: 'back', kind: 'rep', tempo: [1, 1, 2, 0], labels: ['Pull', 'Squeeze', 'Lower', 'Hang'], ecc: false, props: ['pole'], yaw: 30, pitch: 18,
			cue: 'under a pole across two chairs, heels down, body straight; the chest pulls up to the pole and lowers to straight arms',
			k0: { pelvis: -74, hip: two(Lg(0, 4)), knee: [0, 0], foot: [80, 80], hand: two(PL(0.36, 0.75, 0.05, [-0.3, -1, 0.6])), anchor: 'feet' },
			k1: { pelvis: -58, hip: two(Lg(0, 4)), knee: [0, 0], foot: [80, 80], hand: two(PL(0.36, 0.75, 0.05, [-0.3, -1, 0.6])), anchor: 'feet' } },
		{ id: 'twist', name: 'Twists', kind: 'rep', tempo: [1, 0, 1, 0], labels: ['Turn', '—', 'Return', '—'], ecc: false, alt: true, yaw: 85, pitch: 24,
			cue: 'hands on the hips, hips square; the upper body turns to one side and back, then to the other',
			k0: { chest: 2, neck: -2, hip: two(Lg(0, 8)), hand: two(HIPS) },
			k1: { chest: 2, neck: -2, twist: 45, hip: two(Lg(0, 8)), hand: two(HIPS) } },
		{ id: 'chestexp', name: 'Chest Expansions', kind: 'rep', tempo: [1, 1, 1, 0], labels: ['Open', 'Squeeze', 'Cross', '—'], ecc: false, yaw: 78,
			cue: 'front view: the arms open from crossed in front of the chest to a wide T, the chest lifting, then cross again',
			k0: { hip: two(Lg(0, 8)), hand: [C(0.34, 0.2, -0.1, [0, 0, 1]), C(0.38, 0.12, -0.1, [0, 0, 1])] },
			k1: { chest: -4, hip: two(Lg(0, 8)), hand: two(TARM) } },
		{ id: 'shoulderstretch', name: 'Shoulder Stretch', kind: 'rep', tempo: [1, 2, 1, 0], labels: ['Reach', 'Hold', 'Lower', '—'], ecc: false, yaw: 78,
			cue: 'front view: hands on the hips, then both arms reach straight overhead, fingers laced and palms pushed to the ceiling',
			k0: { hip: two(Lg(0, 8)), hand: two(HIPS) },
			k1: { chest: -2, hip: two(Lg(0, 8)), hand: [C(0.02, 0.76, 0.05, [0, 0, 1], [0, 0.4, 1]), C(0.02, 0.76, 0.05, [0, 0, 1], [0, 0.4, -1])] } },
		{ id: 'backrot', name: 'Back Rotations', base: 'floor', kind: 'rep', tempo: [1, 1, 1, 0], labels: ['Open', 'Hold', 'Close', 'Under'], ecc: false, alt: true, yaw: -40, pitch: 30, free: [0, 1],
			cue: 'on all fours, one hand behind the head; the elbow turns down under the chest, then up to the ceiling as the chest opens',
			k0: X(FOURS, { pelvis: 92, twist: 30, hip: two(Lg(92)), hand: [PLANT0, C(-0.08, 0.4, 0.1, [1, 0, -0.3])] }),
			k1: X(FOURS, { pelvis: 72, twist: -45, hip: two(Lg(72)), hand: [PLANT0, C(-0.08, 0.4, 0.1, [0, 0.2, 1])] }) }
	]],
	['Rest', [
		{ id: 'stand', name: 'Stand', aliases: ['Rest'], kind: 'idle', cue: 'standing by, breathing', k0: { chest: 2, neck: -2 } }
	]]
];

function bodyBox(k: Key, ctx: Ctx) {
	const J = fk(k), B = bodyParts(J), s = [sxOf(J, ctx), -minY(B) + (k.lift || 0), 0]; shiftJ(J, s); shiftParts(B, s);
	const b = bounds(B.flatMap((x) => x.L)); return { lo: b.lo[0], hi: b.hi[0], J };
}
/** fill defaults, centre the figure over its anchor, and pin planted hands to the floor */
function prep(def: Partial<FigureDef> & { k0: KeyIn }, group?: string): Figure {
	const keys = [full(def.k0), full(def.k1 || def.k0)];
	let lo = 1e9, hi = -1e9;
	for (const k of keys) { const b = bodyBox(k, { anchor: k.anchor, ax: 0 }); lo = Math.min(lo, b.lo); hi = Math.max(hi, b.hi); }
	const ctx: Ctx = { anchor: keys[0].anchor, ax: -(lo + hi) / 2 };
	const pr = def.plantRef || 0, ref = bodyBox(pr === 0 || pr === 1 ? keys[pr] : Object.assign({}, keys[0], lerpBody(keys[0], keys[1], pr)), ctx).J;
	let reachLo = lo, reachHi = hi;
	for (const k of keys) k.hand = k.hand.map((h, i): Hand => {
		if (h.s !== 'plant') return h;
		const zs = i ? 1 : -1, x = ref.sh[i][0] + h.p[0];
		reachLo = Math.min(reachLo, x - 0.14); reachHi = Math.max(reachHi, x + 0.14);
		return { s: 'world', p: [x, h.p[1], ref.sh[i][2] + zs * h.p[2]], pole: [h.pole![0], h.pole![1], zs * h.pole![2]], hd: h.hd };
	});
	ctx.ax! -= ((reachLo - lo) + (reachHi - hi)) / 2;
	for (const k of keys) k.handM = [mirrorHand(k.hand[1]), mirrorHand(k.hand[0])];
	// a foot on the floor at both ends of the rep is planted — lock it where it starts (unless it's the stepping leg)
	const J0 = bodyBox(keys[0], ctx).J, J1 = bodyBox(keys[1], ctx).J;
	ctx.lock = def.gait ? [null, null] : [0, 1].map((i): Lock => {
		const a = J0.legs[i], b = J1.legs[i], down = (l: Leg) => Math.min(l.toe[1] - 0.028, l.heel[1] - 0.042) < 0.03;
		if (def.lock) return def.lock[i] ? { T: [a.toe[0], 0.028, a.toe[2]], h: nrm([a.toe[0] - a.heel[0], 0, a.toe[2] - a.heel[2]]) } : null;
		if (!down(a) || !down(b) || (def.free || []).includes(i) || (def.swing && def.swing.leg === i)) return null;
		const hv = sub(a.toe, a.heel); hv[1] = 0;
		return { T: [a.toe[0], 0.028 + Math.max(0, a.toe[1] - 0.028 - Math.min(a.toe[1] - 0.028, a.heel[1] - 0.042)), a.toe[2]], h: nrm(hv) };
	});
	ctx.lockM = [0, 1].map((i) => { const lk = ctx.lock![1 - i]; return lk && { T: [lk.T[0], lk.T[1], -lk.T[2]], h: [lk.h[0], lk.h[1], -lk.h[2]] }; });
	if (def.loco && def.loco.paths) {
		const g = def.loco, P0 = g.paths![0];
		g.paths!.forEach((P) => { P.K = prepPath(P.keys); P.fmax = Math.max(0.05, ...P.keys.map((k) => Math.abs(k[1]))); });
		const ti = P0.K!.findIndex((k) => k.fl === 'TD'), td = P0.K![ti], lo = P0.K![(ti + 1) % P0.K!.length];
		const dx = lo.v[0] - td.v[0], dz = (g.absZ ? 1 : -1) * (lo.v[1] - td.v[1]), dist = Math.hypot(dx, dz);
		g.speed = +(dist / (dph(td.ph, lo.ph) * g.period)).toFixed(2); g.dir = dist ? [-dx / dist, 0, -dz / dist] : [1, 0, 0];
		g.sub = P0.K!.filter((k) => k.fl === 'TD').length;
	}
	return Object.assign({ base: 'stand', yaw: 18, pitch: 10, group }, def, { k0: keys[0], k1: keys[1], ctx, props: def.props || keys[0].props || [], loop: loopFor(def) }) as Figure;
}
/** the design's sway is 0.83 and 2.1 rad/s; the nearest pair that repeats within a few whole breaths keeps its character and lets a settled figure loop */
function loopFor(def: Partial<FigureDef>) {
	const P = (def.kind === 'hold' || def.kind === 'stretch') && def.breath ? def.breath[0] + def.breath[1] : 1.8 + 2.7;
	let best = { period: P, w: [0.83, 2.1], err: 1e9 };
	for (let m = 1; m <= 4; m++) {
		const L = m * P, w = [0.83, 2.1].map((f) => (2 * Math.PI * Math.max(1, Math.round((f * L) / (2 * Math.PI)))) / L);
		const err = Math.abs(w[0] - 0.83) + Math.abs(w[1] - 2.1);
		if (err < best.err) best = { period: L, w, err };
		if (err < 0.2) break;
	}
	return { period: best.period, w: best.w };
}
/** every figure, in the library's order */
export const FIGURES: Figure[] = [];
for (const [g, list] of LIB) for (const d of list) FIGURES.push(prep(d, g));
/** the library's sections, each with its figure ids */
export const GROUPS: [string, string[]][] = LIB.map(([g, list]) => [g, list.map((d) => d.id)]);
const WP = {} as Record<Waypoint, Figure>;
for (const k of Object.keys(WAYPOINTS) as Waypoint[]) WP[k] = prep({ k0: WAYPOINTS[k], props: WAYPOINTS[k].props });
const byName = new Map<string, Figure>();
for (const e of FIGURES) { byName.set(e.name, e); for (const a of e.aliases || []) byName.set(a, e); }
/** plans.ts Exercise.name → its figure. Not here → null, never a stand-in. */
export const figureFor = (name: string): Figure | null => byName.get(name) || null;
function route(a: Waypoint, b: Waypoint): Waypoint[] {
	if (a === b) return [a];
	const prev: Partial<Record<Waypoint, Waypoint | null>> = { [a]: null }, q = [a];
	while (q.length) { const n = q.shift()!; for (const m of GRAPH[n]) if (!(m in prev)) { prev[m] = n; q.push(m); } }
	const out: Waypoint[] = []; for (let n: Waypoint | null | undefined = b; n != null; n = prev[n]) out.unshift(n); return out;
}

/* ---------- time: tempo, holds, breath ---------- */
const easeSine = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(u, 0, 1));
/** ease in and out, cubic */
export const easeCubic = (u: number) => { u = clamp(u, 0, 1); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
function breathAt(tau: number, inh: number, exh: number) {
	const T = inh + exh, c = ((tau % T) + T) % T, n = Math.floor(tau / T);
	return c < inh ? { b: easeSine(c / inh), phase: 0, u: c / inh, n } : { b: 1 - easeSine((c - inh) / exh), phase: 1, u: (c - inh) / exh, n };
}
/**
 * where the figure is at tau seconds into an exercise:
 *  ambient — two demo reps at tempo, then the start pose, breathing (the default)
 *  still   — the work pose and a breath (forced when the OS asks for reduced motion)
 *  pace    — keeps going at tempo, for as long as its clock runs
 */
export function timeline(ex: Figure, mode: Mode, tau: number): Timeline {
	tau = Math.max(0, tau);
	const idle = breathAt(tau, 1.8, 2.7);
	if (ex.kind === 'idle') return { d: 0, b: idle.b, amp: 0.7, sway: 1, segs: [['Inhale', 1.8], ['Exhale', 2.7]], seg: idle.phase, u: idle.u, rep: 0, label: idle.phase ? 'Exhale' : 'Inhale', sub: 'rest' };
	if (ex.kind === 'rep') {
		const tempo = ex.tempo!, labels = ex.labels!;
		const T = tempo.reduce((a, b) => a + b, 0), segs = tempo.map((s, i): [string, number] => [labels[i], s]);
		if (mode === 'still') return { d: 1, b: idle.b, amp: 0.6, sway: 0.5, segs, seg: 1, u: 0.5, rep: 0, label: 'Still', sub: 'reduced motion' };
		const n = mode === 'pace' ? Infinity : 2;
		if (tau >= n * T) return { d: 0, b: idle.b, amp: 0.7, sway: 1, segs, seg: -1, u: 0, rep: 0, label: 'Ready', sub: 'tap to replay', settled: true };
		const rep = Math.floor(tau / T); let c = tau - rep * T, k = 0;
		while (k < 3 && c >= tempo[k]) { c -= tempo[k]; k++; }
		const u = tempo[k] ? c / tempo[k] : 1;
		const out = ex.ecc ? easeSine : easeCubic, back = ex.ecc ? easeCubic : easeSine;
		const d = k === 0 ? out(u) : k === 1 ? 1 : k === 2 ? 1 - back(u) : 0;
		return { d, b: ex.ecc ? d : 1 - d, amp: 0.8, sway: 0, segs, seg: k, u, rep, label: labels[k], sub: mode === 'pace' ? `rep ${rep + 1}` : `rep ${rep + 1} of ${n}` };
	}
	const [inh, exh] = ex.breath!, br = breathAt(tau, inh, exh), segs: [string, number][] = [['Inhale', inh], ['Exhale', exh]];
	const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
	const sub = mode === 'still' ? 'reduced motion' : `${clock(Math.min(tau, ex.hold!))} / ${clock(ex.hold!)}`;
	if (ex.kind === 'hold') {
		const d = mode === 'still' ? 1 : easeCubic(tau / 1.2);
		return { d, b: br.b, amp: mode === 'still' ? 0.6 : 1.2, sway: mode === 'still' ? 0.3 : 1, segs, seg: br.phase, u: br.u, rep: 0, label: br.phase ? 'Exhale' : 'Inhale', sub };
	}
	const ex2 = br.n + (br.phase ? easeSine(br.u) : 0);
	const d = mode === 'still' ? 1 : clamp(0.3 + 0.24 * ex2, 0, 1);
	return { d, b: br.b, amp: mode === 'still' ? 0.6 : 1, sway: 0.6, segs, seg: br.phase, u: br.u, rep: 0, label: br.phase ? 'Exhale · sink' : 'Inhale · lengthen', sub };
}

/** body pose at a timeline sample: tempo depth, breath, sway, step lifts; head and neck read a slightly earlier sample */
function poseAt(ex: Figure, tl: Timeline, tlLag: Timeline, t: number): Angles {
	const b = lerpBody(ex.k0, ex.k1, tl.d), lag = lerpBody(ex.k0, ex.k1, tlLag.d);
	b.neck = lag.neck; b.head = lag.head;
	const br = (tl.b - 0.5) * tl.amp;
	b.chest -= 3 * br; b.spine -= 1.2 * br; b.neck += 1.5 * br;
	b.pelvis += tl.sway! * (0.5 * Math.sin(t * ex.loop.w[0]) + 0.3 * Math.sin(t * ex.loop.w[1]));
	if (ex.gait && (tl.seg === 0 || tl.seg === 2)) { const l = tl.seg === 0 ? 1 : 0, s = Math.sin(Math.PI * tl.u); b.knee[l] += ex.gait[0] * s; b.hip[l][0] += ex.gait[1] * s; }
	if (ex.swing) { const w = ex.swing, s = Math.sin(Math.PI * tl.d); for (const i of w.leg === 'both' ? [0, 1] : [w.leg]) { b.knee[i] += w.knee * s; b.hip[i][0] += w.hip * s; } }
	return b;
}
/* ---------- locomotion: a treadmill. The body stays put, the ground scrolls, feet in contact move with the ground ---------- */
const frac = (x: number) => x - Math.floor(x);
const smoother = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);
function locoTL(ex: Figure, mode: Mode, tau: number): LocoTimeline {
	const g = ex.loco!, T = g.period, up = 0.7, down = 0.9, hold = mode === 'pace' ? 1e9 : g.cycles * T, sub = g.sub || 1;
	const spm = Math.round((60 * 2 * sub) / T);
	const info = spm + ' steps/min' + (g.speed ? ' · ' + g.speed + ' m/s' : ' · in place');
	const segs = ex.tempo!.map((x, i): [string, number] => [ex.labels![i], x]);
	if (mode === 'still') return { ph: 0.3, r: 1, I: 0, still: true, d: 0, segs, seg: -1, u: 0, rep: 0, label: 'Still', sub: 'reduced motion', b: 0.5, amp: 0 };
	let r: number, I: number;
	if (tau < up) { r = easeSine(tau / up); I = tau / 2 - (up / (2 * Math.PI)) * Math.sin((Math.PI * tau) / up); }
	else if (tau < up + hold) { r = 1; I = up / 2 + (tau - up); }
	else if (tau < up + hold + down) { const a = tau - up - hold; r = 1 - easeSine(a / down); I = up / 2 + hold + a / 2 + (down / (2 * Math.PI)) * Math.sin((Math.PI * a) / down); }
	else { r = 0; I = up / 2 + hold + down / 2; }
	const ph = tau / T, settled = tau >= up + hold + down, br = breathAt(tau, 1.8, 2.7);
	return {
		ph, r, I, d: 0, segs, seg: settled ? -1 : frac(ph) < 0.5 ? 0 : 2, u: frac(ph * 2), rep: Math.floor(ph), settled, b: br.b, amp: settled ? 0.7 : 0.3,
		label: settled ? 'Ready' : ex.labels![frac(ph) < 0.5 ? 0 : 2], sub: settled ? 'tap to replay' : info
	};
}
/* keyframed foot paths: [phase, forward, lateral, height, pitch, 'TD'|'LO'] — straight at ground speed between TD and LO, Hermite curves in the air */
function evalPath(K: Knot[], ph: number) {
	ph = frac(ph); const n = K.length;
	let i = n - 1; for (let k = 0; k < n; k++) if (K[k].ph <= ph) i = k;
	const a = K[i], b = K[(i + 1) % n], span = dph(a.ph, b.ph), u = (dph(a.ph, ph) % 1) / span;
	if (a.fl === 'TD') return { v: a.v.map((x, j) => lerp(x, b.v[j], u)), stance: true, u, p0: a.v[3], sw: 0, loP: 0, stP: 0 };
	let j = i; while (K[j].fl !== 'LO') j = (j - 1 + n) % n;
	let m = i; while (K[(m + 1) % n].fl !== 'TD') m = (m + 1) % n;
	const lo = K[j], td = K[(m + 1) % n], sw = (dph(lo.ph, ph) % 1) / dph(lo.ph, td.ph);
	let q = j; while (K[q].fl !== 'TD') q = (q - 1 + n) % n;
	const h00 = 2 * u * u * u - 3 * u * u + 1, h10 = u * u * u - 2 * u * u + u, h01 = -2 * u * u * u + 3 * u * u, h11 = u * u * u - u * u;
	return { v: a.v.map((x, k) => h00 * x + h10 * span * a.tan[k] + h01 * b.v[k] + h11 * span * b.tan[k]), stance: false, u, p0: 0, sw, loP: lo.v[3], stP: K[q].v[3] };
}
function pathFrame(ex: Figure, mode: Mode, tau: number, t: number, wx: number): Frame {
	const g = ex.loco!, tl = locoTL(ex, mode, tau), r = tl.r, h = [1, 0, 0], px = wx || 0;
	const body = lerpBody(ex.k0, ex.k0, 0);
	body.pelvis = (ex.k0.pelvis || 0) + (g.lean || 0) * r; body.neck = (ex.k0.neck || 0) - (g.lean || 0) * 0.6 * r;
	const br = (tl.b - 0.5) * tl.amp; body.chest -= 3 * br; body.spine -= 1.2 * br;
	const offT = (p: number) => 0.17 * Math.cos(p * D) + 0.055 * Math.sin(p * D);
	const legs: Gait['legs'] = [], info: { stance: boolean; s: number; f: number; y: number; fmax: number; wgt: number }[] = [];
	for (let i = 0; i < 2; i++) {
		const P = g.paths![i], zs = i ? 1 : -1, e = evalPath(P.K!, tl.ph + (P.off || 0));
		let [f, l, y, p] = e.v; y = Math.max(0, y);
		const z0 = zs * g.width!, z = g.absZ ? z0 + r * (l - z0) : zs * (g.width! + r * l);
		f *= r; y *= r; p *= r;
		const rx = e.stance ? offT(e.p0 * r) - offT(p) : (offT(e.stP * r) - offT(e.loP * r)) * (1 - easeSine(e.sw));
		legs.push({ ank: [px + f + rx, footClear(p) + y, z], pitch: p, pole: P.pole && nrm(P.pole) });
		// how much this foot still bears weight: 1 in contact, fading over the first and last quarter of the swing (keeps the pelvis continuous)
		const wgt = e.stance ? 1 : Math.max(0, 1 - e.sw / 0.25, (e.sw - 0.75) / 0.25);
		info.push({ stance: e.stance, s: e.u, f, y, fmax: P.fmax!, wgt });
	}
	const sink = Math.max(...info.map((o) => (o.stance ? Math.sin(Math.PI * o.s) : 0))), air = Math.min(...info.map((o) => 1 - o.wgt));
	const bob = -g.bob! * sink + g.bob! * air;
	let py = (g.hipH || 0.97) + bob * r;
	if (g.yawFrom != null) { body.yaw = clamp(g.yawK! * info[g.yawFrom].f, -g.yawMax!, g.yawMax!); body.twist = -0.85 * body.yaw; }
	for (let i = 0; i < 2; i++) {
		const a = legs[i].ank, yw = (body.yaw || 0) * D, hz = (i ? 1 : -1) * 0.09, hx = px + hz * Math.sin(yw), hzz = hz * Math.cos(yw);
		const dx = a[0] - hx, dz = a[2] - hzz, wgt = r < 0.05 ? 1 : info[i].wgt;
		py = Math.min(py, a[1] + Math.sqrt(Math.max(0.01, 0.862 ** 2 - dx * dx - dz * dz)) + 0.07 * Math.cos(body.pelvis * D) + (1 - wgt) * 0.4);
	}
	const sw = [0, 1].map((j) => ((g.armAmp || 0) * info[1 - j].f) / (info[1 - j].fmax || 1));
	const hand = sw.map((v) => (g.arm === 'T' ? C(0.06, 0.12, 0.7, [0, 1, 0]) : C(0.05 + v, -0.1 + 0.4 * Math.max(-0.1, v), 0.17, [-1, -0.2, 0.3])));
	const c: Ctx = { anchor: 'pelvis', ax: px, dx: px, gait: { px, py, legs, h } };
	const scene = solve(body, hand, hand, 0, c, c, ex.props), J = scene.J;
	for (let i = 0; i < 2; i++) {
		const l = J.legs[i], th = Math.atan2(l.knee[0] - l.hip[0], l.hip[1] - l.knee[1]) / D, shn = Math.atan2(l.ank[0] - l.knee[0], l.knee[1] - l.ank[1]) / D;
		body.hip[i] = [th + body.pelvis, body.hip[i][1], body.hip[i][2]]; body.knee[i] = th - shn; body.foot[i] = legs[i].pitch;
	}
	return { tl, body, props: ex.props, lock: null, scene, ground: { o: scl(g.dir!, g.speed! * tl.I), gravel: g.speed! > 0 && mode !== 'still' } };
}
function gaitFrame(ex: Figure, mode: Mode, tau: number, t: number, wx: number): Frame {
	if (ex.loco!.paths) return pathFrame(ex, mode, tau, t, wx);
	const g = ex.loco!, tl = locoTL(ex, mode, tau), r = tl.r, T = g.period, sub = g.sub || 1, duty = g.duty!;
	const dir = g.dir || [1, 0, 0], h = [1, 0, 0];
	const Lfull = g.speed! * (T / sub) * duty, L = Lfull * r;
	const body = lerpBody(ex.k0, ex.k0, 0);
	body.pelvis = (ex.k0.pelvis || 0) + (g.lean || 0) * r;
	const br = (tl.b - 0.5) * tl.amp; body.chest -= 3 * br; body.spine -= 1.2 * br;
	const px = wx || 0, legs: Gait['legs'] = [], info: { stance: boolean; s: number; along: number; y: number }[] = [];
	let trailX = 0;
	for (let i = 0; i < 2; i++) {
		const off = g.cross ? i * 0.5 : i * 0.5, q = tl.ph * sub + off, psi = frac(q), k = Math.floor(q);
		let along: number, y = 0, pitch: number, fwd = 0, s: number, roll = 0;
		const stance = psi < duty;
		if (stance) {
			s = psi / duty; along = L / 2 - L * s;
			pitch = g.toes ? -16 : g.run ? lerp(-4, -32, s) : s < 0.15 ? lerp(14, 0, s / 0.15) : s < 0.6 ? 0 : lerp(0, -32, (s - 0.6) / 0.4);
			roll = 1;
		} else {
			s = (psi - duty) / (1 - duty);
			const e = g.run ? smoother(s) : easeSine(s);
			along = -L / 2 + L * e;
			y = g.lift! * r * Math.sin(Math.PI * Math.pow(s, g.run && g.speed ? 0.7 : 1));
			fwd = (g.kneeFwd || 0) * r * Math.sin(Math.PI * s);
			pitch = g.toes ? -16 - 34 * Math.sin(Math.PI * s) : g.run ? lerp(-32, -4, s) : lerp(-32, 14, e);
		}
		pitch *= r;
		// rolling foot: the point touching the floor (heel, sole, then toe) moves with the ground; the ankle rolls around it
		const offH = (p: number) => -0.05 * Math.cos(p * D) + 0.045 * Math.sin(p * D), offT = (p: number) => 0.17 * Math.cos(p * D) + 0.055 * Math.sin(p * D);
		const p0 = (g.toes ? -16 : g.run ? -4 : 0) * r, rollOff = (p: number) => (p > 0 ? offH(0) - offH(p) : p < 0 ? offT(Math.max(p, p0)) - offT(p) : 0);
		const pS = (g.toes ? -16 : g.run ? -4 : 14) * r, pE = (g.toes ? -16 : -32) * r;
		let rx = 0;
		if (roll) rx = rollOff(pitch);
		else { const e = g.run ? smoother(s) : easeSine(s); rx = (1 - e) * rollOff(pE) + e * rollOff(pS); }
		let x0 = 0;
		if (g.cross && i === 1) {
			const X = (n: number) => (n % 2 ? 0.13 : -0.13) * r;
			x0 = stance ? X(k) : lerp(X(k), X(k + 1), easeSine(s));
			trailX = x0;
		}
		const zs = i ? 1 : -1;
		const ank = [px + x0 + rx + dir[0] * along + fwd, footClear(pitch) + y, zs * (g.width ?? 0.11) + dir[2] * along];
		legs.push({ ank, pitch }); info.push({ stance, s, along, y });
	}
	// pelvis: a walk rides highest over the stance leg; a run sinks into stance and floats in flight; never out of reach
	let bob = 0;
	const st = info.filter((o) => o.stance);
	if (g.run) bob = st.length ? -g.bob! * Math.max(...st.map((o) => Math.sin(Math.PI * o.s))) : g.bob!;
	else bob = st.length ? g.bob! * (Math.max(...st.map((o) => Math.sin(Math.PI * o.s))) - 0.5) : 0;
	let py = (g.hipH || 0.99) + bob * r;
	for (let i = 0; i < 2; i++) if (info[i].stance || r < 0.05) {
		const a = legs[i].ank, dx = a[0] - px, dz = a[2] - (i ? 1 : -1) * 0.09;
		py = Math.min(py, a[1] + Math.sqrt(Math.max(0.01, 0.862 ** 2 - dx * dx - dz * dz)) + 0.07 * Math.cos(body.pelvis * D));
	}
	if (g.yawAmp) body.yaw = g.yawAmp * (trailX / 0.13);
	// arms counter-swing the legs
	const sw = [0, 1].map((j) => (g.speed ? (-(g.armAmp || 0) * info[j].along) / (Lfull / 2 || 1) : ((g.armAmp || 0) * (info[1 - j].y - info[j].y)) / (g.lift || 1)));
	const hand = sw.map((v) => (g.arm === 'T' ? C(0, 0.2, 0.74, [0, 1, 0]) : g.arm === 'run' ? C(0.04 + v, -0.1 + 0.3 * v, 0.2, [-1, -0.2, 0.3]) : H(0.03 + v, -0.52, 0.05, [-1, 0, 0.25])));
	const c: Ctx = { anchor: 'pelvis', ax: px, dx: px, gait: { px, py, legs, h } };
	const scene = solve(body, hand, hand, 0, c, c, ex.props);
	// write the IK legs back as angles, so a transition can start from exactly this pose
	const J = scene.J;
	for (let i = 0; i < 2; i++) {
		const l = J.legs[i], th = Math.atan2(l.knee[0] - l.hip[0], l.hip[1] - l.knee[1]) / D, sh = Math.atan2(l.ank[0] - l.knee[0], l.knee[1] - l.ank[1]) / D;
		body.hip[i] = [th + body.pelvis, body.hip[i][1], body.hip[i][2]]; body.knee[i] = th - sh; body.foot[i] = legs[i].pitch;
	}
	return { tl, body, props: ex.props, lock: null, scene, ground: { o: scl(dir, g.speed! * tl.I), gravel: g.speed! > 0 && mode !== 'still' } };
}
/** where a figure is in time — a walk or a run on its stride clock, everything else on its tempo or breath */
export const clockOf = (ex: Figure, mode: Mode, tau: number): Timeline => (ex.loco ? locoTL(ex, mode, tau) : timeline(ex, mode, tau));
/** tau from which a figure only breathes, and repeats every loop.period seconds after — null when it never settles (pace) */
export function settledFrom(ex: Figure, mode: Mode): number | null {
	if (mode === 'pace' && ex.kind === 'rep') return null;
	if (mode === 'still' || ex.kind === 'idle') return 0;
	if (ex.loco) return 0.7 + ex.loco.cycles * ex.loco.period + 0.9;
	if (ex.kind === 'rep') return 2 * ex.tempo!.reduce((a, b) => a + b, 0);
	if (ex.kind === 'hold') return 1.2;
	// a stretch sinks for three breaths, then stays put
	return 3 * (ex.breath![0] + ex.breath![1]);
}
/** one frame of a figure, tau seconds into it at clock time t; wx is where it stands (carried over from the transition that brought it here) */
export function figureFrame(ex: Figure, mode: Mode, tau: number, t: number, wx?: number): Frame {
	wx = wx || 0;
	if (ex.loco) return gaitFrame(ex, mode, tau, t, wx);
	const tl = timeline(ex, mode, tau);
	let body = poseAt(ex, tl, timeline(ex, mode, tau - 0.1), t), hA = ex.k0.hand, hB = ex.k1.hand, anchor = ex.ctx.anchor;
	if (ex.alt && tl.rep % 2) { body = mirrorBody(body); hA = ex.k0.handM!; hB = ex.k1.handM!; anchor = (anchor && MIRROR_ANCHOR[anchor]) || anchor; }
	const c: Ctx = { anchor, ax: ex.ctx.ax! + wx, dx: wx, lock: ex.alt && tl.rep % 2 ? ex.ctx.lockM : ex.ctx.lock };
	return { tl, body, props: ex.props, lock: c.lock ?? null, scene: solve(body, hA, hB, tl.d, c, c, ex.props) };
}
const delta = (A: Angles, B: Angles) => Math.max(Math.abs(A.pelvis - B.pelvis), Math.abs(A.spine - B.spine), Math.abs((A.roll || 0) - (B.roll || 0)), ...[0, 1].flatMap((i) => [Math.abs(A.hip[i][0] - B.hip[i][0]), Math.abs(A.hip[i][1] - B.hip[i][1]), Math.abs(A.knee[i] - B.knee[i]), Math.abs(wrap(B.foot[i] - A.foot[i])) * 0.5]));

/* ---------- transitions: a route of hops, each pinned to a contact both ends share ---------- */
const PINS = ['feet', 'toes', 'knees', 'footR', 'footL', 'kneeL', 'kneeR'] as const;
function keyBottom(J: Joints, k: (typeof PINS)[number]) {
	const L = J.legs, fb = (l: Leg) => Math.min(l.heel[1] - 0.042, l.toe[1] - 0.028);
	return {
		feet: Math.max(fb(L[0]), fb(L[1])), toes: Math.max(L[0].toe[1], L[1].toe[1]) - 0.028, knees: Math.max(L[0].knee[1], L[1].knee[1]) - 0.056,
		footL: fb(L[0]), footR: fb(L[1]), kneeL: L[0].knee[1] - 0.056, kneeR: L[1].knee[1] - 0.056
	}[k];
}
function nodeOf(kind: 'wp', x: Waypoint, mode: Mode): Node;
function nodeOf(kind: 'ex', x: Figure, mode: Mode): Node;
function nodeOf(kind: 'wp' | 'ex', x: Waypoint | Figure, mode: Mode): Node {
	if (kind === 'wp') { const w = WP[x as Waypoint]; return { body: w.k0, hand: w.k0.hand, ctx: w.ctx, props: w.props, name: WPN[x as Waypoint] }; }
	const f = x as Figure, d0 = timeline(f, mode, 0).d;
	const hand = f.k0.hand.map((a, i) => { const b = f.k1.hand[i]; return a.s === 'world' && b.s === 'world' ? Object.assign({}, a, { p: lerpV(a.p, b.p, d0) }) : d0 > 0.5 ? b : a; });
	return { body: lerpBody(f.k0, f.k1, d0), hand, ctx: f.ctx, props: f.props, name: f.name, lock: f.ctx.lock };
}
const solveN = (n: Node, c: Ctx) => solve(n.body, n.hand, n.hand, 0, c, c, []).J;
/** freeze the body as it is now; floating hands ride with the chest, planted hands stay put */
export function snapshot(body: Angles, J: Joints, props: string[], lock?: Lock[] | null): Node {
	const hand = J.arms.map((a, i): Hand => {
		if (a.T[1] < 0.08) return { s: 'world', p: a.T, pole: a.pole, hd: a.hd };
		const zs = i ? 1 : -1, q = mv(tr(J.Rc), sub(a.T, J.chest)), pl = mv(tr(J.Rc), a.pole);
		return { s: 'chest', p: [q[0], q[1], zs * q[2]], pole: [pl[0], pl[1], zs * pl[2]], hd: a.hd };
	});
	return { body, props, ctx: { sx: J.shift[0] }, hand, name: '', lock: lock ? lock.map((lk, i) => lk && { T: J.legs[i].toe.slice(), h: lk.h, abs: true }) : null };
}
/** from a snapshot to a figure: leave straight for the next waypoint, enter through every waypoint — the hops, and where the figure ends up */
export function planRoute(snap: Node, fromBase: Waypoint, to: Figure, mode: Mode): { hops: Hop[]; total: number; wx: number } {
	const nodes: Node[] = [snap];
	if (fromBase !== to.base) for (const b of route(fromBase, to.base).slice(1)) nodes.push(nodeOf('wp', b, mode));
	const tgt = nodeOf('ex', to, mode);
	if (nodes.length > 1 && delta(nodes[nodes.length - 1].body, tgt.body) < 6) nodes.pop();
	nodes.push(tgt);
	const hops: Hop[] = [];
	let Js = solveN(snap, snap.ctx), offA = 0, A = snap;
	for (let i = 1; i < nodes.length; i++) {
		const B = nodes[i];
		if (delta(A.body, B.body) < 4 && i < nodes.length - 1) continue;
		const JBn = solveN(B, B.ctx);
		let pin: string = 'pelvis', best = 0.05;
		for (const k of PINS) { const y = Math.max(keyBottom(Js, k), keyBottom(JBn, k)); if (y < best - 1e-3) { best = y; pin = k; } }
		const ax = anchorPt(Js, pin), cP: Ctx = { anchor: pin as Anchor, ax };
		const JB = solveN(B, Object.assign({ dx: 0 }, cP)), offB = JB.shift[0] - JBn.shift[0];
		const lift = [0, 1].map((l) => {
			const step = pin === 'footR' || pin === 'kneeR' ? l === 0 : pin === 'footL' || pin === 'kneeL' ? l === 1 : false;
			return step ? Math.min(1, len(sub(JB.legs[l].ank, Js.legs[l].ank)) / 0.45) : 0;
		});
		const bench = B.props.includes('bench') ? JB.benchAt : A.props.includes('bench') ? Js.benchAt : null;
		const reach = Math.max(...[0, 1].map((l) => { const a = sub(Js.arms[l].W, Js.sh[l]), b = sub(JB.arms[l].W, JB.sh[l]); return Math.acos(clamp(dt(nrm(a), nrm(b)), -1, 1)) * 0.55 + Math.abs(len(a) - len(b)); }));
		const dur = Math.min(1.9, Math.max(0.6, 0.55 + delta(A.body, B.body) / 150, 0.45 + reach / 1.3));
		hops.push({ A, B, cA: Object.assign({ dx: offA }, cP), cB: Object.assign({ dx: offB }, cP), lift, bench, dur, pin });
		Js = JB; offA = offB; A = B;
	}
	hops.forEach((h, k) => { h.first = k === 0; h.last = k === hops.length - 1; });
	if (hops.length) {
		const f = hops[0], l = hops[hops.length - 1];
		f.lockA = snap.lock || null;
		l.lockB = tgt.lock ? tgt.lock.map((lk) => lk && { T: [lk.T[0] + offA, lk.T[1], lk.T[2]], h: lk.h, abs: true }) : null;
	}
	// long routes compress so no switch takes much more than five seconds
	const tot = hops.reduce((s, h) => s + h.dur, 0);
	if (tot > 5.5) { const k = Math.max(0.65, 5.5 / tot); for (const h of hops) h.dur = Math.max(0.5, h.dur * k); }
	return { hops, total: hops.reduce((s, h) => s + h.dur, 0), wx: offA };
}
/** one frame of a hop, u 0..1 through it */
export function hopFrame(hop: Hop, u: number): { body: Angles; props: string[]; scene: Scene } {
	// ease into the first hop and out of the last; flow through the waypoints between
	const e = hop.first && hop.last ? easeCubic(u) : hop.first ? 1 - Math.cos((Math.PI * u) / 2) : hop.last ? Math.sin((Math.PI * u) / 2) : u;
	const b = lerpBody(hop.A.body, hop.B.body, e);
	const sw = Math.sin(Math.PI * e);
	for (let l = 0; l < 2; l++) if (hop.lift[l]) { b.knee[l] += 40 * hop.lift[l] * sw; b.hip[l][0] += 28 * hop.lift[l] * sw; }
	let props = (e < 0.5 ? hop.A.props : hop.B.props).filter((p) => p !== 'bench');
	if (hop.bench) props = props.concat('bench');
	let cA = hop.cA;
	if (hop.lockA || hop.lockB) {
		const lock: Lock[] = [], lockW: number[] = [];
		for (let i = 0; i < 2; i++) {
			const a = hop.lockA && hop.lockA[i], c = hop.lockB && hop.lockB[i];
			if (a && c) { lock[i] = { T: lerpV(a.T, c.T, e), h: nrm(lerpV(a.h, c.h, e)), abs: true }; lockW[i] = 1; }
			else if (a) { lock[i] = a; lockW[i] = 1 - e; } else if (c) { lock[i] = c; lockW[i] = e; } else { lock[i] = null; lockW[i] = 0; }
		}
		cA = Object.assign({}, hop.cA, { lock, lockW });
	}
	return { body: b, props, scene: solve(b, hop.A.hand, hop.B.hand, e, cA, hop.cB, props, hop.bench) };
}
/** a camera at an angle on a framing, its figure standing at x */
export function cameraAt(yaw: number, pitch: number, fr: Framing, x = 0): Camera {
	const a = yaw * D;
	return { yaw, pitch, center: [x + Math.cos(a) * fr.slide, fr.y, -Math.sin(a) * fr.slide], span: fr.span };
}
const FRAMINGS = new WeakMap<Figure, Framing>();
/** the closest framing that holds the whole move: someone standing fills the grid, someone lying down is centred in it — nothing is cut off, nothing sits in a corner */
export function framingOf(f: Figure): Framing {
	const had = FRAMINGS.get(f);
	if (had) return had;
	const { r, u } = camera(cameraAt(f.yaw, f.pitch, { span: 2, y: 0, slide: 0 }));
	const lo = [1e9, 1e9], hi = [-1e9, -1e9];
	const put = (p: V3, rad: number) => [dt(p, r), dt(p, u)].forEach((v, k) => { lo[k] = Math.min(lo[k], v - rad); hi[k] = Math.max(hi[k], v + rad); });
	const T = f.loco ? f.loco.period * 2 : f.tempo ? 2 * f.tempo.reduce((a, b) => a + b, 0) : 3 * (f.breath ? f.breath[0] + f.breath[1] : 1);
	for (let k = 0; k <= 24; k++) {
		const t = (T * k) / 24, J = figureFrame(f, 'ambient', t, t, 0).scene.J;
		put(J.pelvis, 0.13); put(J.chest, 0.13); put([J.pelvis[0], 0, 0], 0);
		put(add(J.head, mv(J.Rh, [0.02, 0.08, 0])), 0.12);
		for (const l of J.legs) { put(l.knee, 0.06); put(l.heel, 0.045); put(l.toe, 0.03); }
		for (const a of J.arms) { put(a.E, 0.045); put(add(a.W, scl(sub(a.H, a.W), 2.1)), 0.02); }
	}
	const span = clamp(Math.max(hi[0] - lo[0], hi[1] - lo[1]) + 0.12, 1.5, 2.4);
	const out = { span, y: (lo[1] + hi[1]) / 2 / u[1], slide: (lo[0] + hi[0]) / 2 };
	FRAMINGS.set(f, out);
	return out;
}
/** the camera a figure is drawn with, standing at x */
export const cameraFor = (f: Figure, x = 0): Camera => cameraAt(f.yaw, f.pitch, framingOf(f), x);
/** a figure's key pose under reduced motion — what a tile, the snapshot and a still Slot show */
export function keyGrid(f: Figure, N = GRID): Grid {
	const fr = figureFrame(f, 'still', 5, 0, 0);
	return render(fr.scene, cameraFor(f), N, fr.ground);
}
