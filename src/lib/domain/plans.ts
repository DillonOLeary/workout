import { PRACTICES, composePlan, type Block, type Exercise, type Plan, type PrepItem, type Routines } from './plan';

/** One sentence per exercise on why it is in the plan — the floor-level cousin of The Plan › why; shown on the About sheet. */
const WHY: Record<string, string> = {
	'Goblet Squat': 'The squat pattern with the load held in front, which keeps the torso honest and the knees free — the one lower-body lift every week needs.',
	'Romanian Deadlift': 'The hinge: hamstrings and glutes at length, the pattern a run leans on and a squat doesn\'t train.',
	'Shoulder Press': 'The vertical push: shoulders and triceps, the one press the chest press doesn\'t cover.',
	'Seated Row': 'The horizontal pull that balances the press — upper back and biceps, the posture muscles.',
	'Long-Lever Plank': 'Core as a hold against extension; the long lever roughly doubles the abdominal work of a plank at the same length.',
	'DB Reverse Lunge': 'The squat on one leg at a time — balance and the front leg\'s glute, without the knee stress of stepping forward.',
	'Chest Press': 'The horizontal push: chest, shoulders and triceps, at the plan\'s maintenance dose.',
	'Lat Pulldown': 'The vertical pull that pairs with the press overhead; lats and grip.',
	'DB Glute Bridge': 'Hip extension with the knees bent, which isolates the glutes the way a hinge can\'t.',
	'Standing Calf Raise': 'Calves absorb more force in running than any other muscle, and calf strength tracks running economy in trials.',
	'Deep Goblet Squat': 'The squat through its whole range — loaded full-range work improves how far a joint moves about as much as stretching does.',
	'Band Face Pull': 'The one shoulder-health input with a trial behind it: rear delts and the external rotators, the muscles pressing forgets.',
	'Leg Curl': 'Hamstrings at length, seated — trained long they grew about half again more in a direct trial.',
	'Copenhagen Plank': 'The adductor exercise with an injury-prevention trial behind it; the top of the side plank\'s ladder.',
	'Dead Bug': 'Core against extension while the limbs move — the low back learns to stay down while the legs work.',
	'Side Plank': 'The core from the side, one side at a time; its ladder ends at the Copenhagen plank.',
	'Push-up': 'The horizontal push with no gym — at matched effort it builds the same upper body as a bench press.',
	'Split Squat': 'The squat made hard by putting it on one leg — with no weight to add, the variant is the progression.',
	'Band Row': 'The horizontal pull wherever a band goes — the cable row\'s job, done seated with the band round the feet.',
	'Calf stretch': 'The run and the calf raise both shorten the calves; this is the length back.',
	'Hip flexor stretch': 'Sitting and running both keep the hip flexors short; a long one is what lets the glute finish a stride.',
	'Hamstring stretch': 'The hinge and the run both load the hamstrings; the stretch keeps the bottom of the hinge honest.',
	'Doorway chest stretch': 'Pressing and a desk both round the shoulders forward; the doorway opens the chest so the pull has somewhere to go.',
	'Strap hamstring stretch': 'Running tightens the hamstrings; on the back, with the spine supported, they lengthen without the low back taking over.',
	'Bent-knee calf stretch': 'With the knee bent the stretch moves to the soleus, the low calf a run loads most.',
	'Frog': 'The inner thighs right up to the groin, the hips opening wide — the range wide-legged poses ask for, deeper than the butterfly.',
	'90/90 Switches': 'The hip turning in and out under control — the rotation cross-legged sitting is made of, and nothing else in the week asks for.',
	'Down Dog to Cobra': 'The back of the body, then the front: shoulders overhead and calves long one way, spine and hips open the other.',
	'Lizard Pose': 'A long lunge with the elbows heading for the mat: the back hip\'s front and the front hip\'s groin at once.',
	'Deep Squat Hold': 'Ankles, knees and hips all at the end of their bend, the body\'s own weight doing the stretching.',
	'Deep Squat Twist': 'The upper back turning while the hips hold the bottom of the squat — a desk takes this one first.',
	'Side Lunge Shift': 'Inner thighs and hamstrings under load, side to side — the one direction running never goes.',
	'Crab Reach': 'Chest, shoulders and the front of the hips opened at once — everything a chair and a pair of boxing gloves close.',
	'Low Lunge': 'Hip flexors at length with the back knee down — the reach the run and the chair both take away.',
	'Half Splits': 'Hamstrings at length from the kneel, one leg at a time.',
	'Chair Pose': 'A squat you hold: quads and glutes under time, the strength pose of the hips routine.',
	'Warrior II': 'Hips open, the front knee working, the arms held — strength and balance in one shape.',
	'Pigeon': 'The deep hip rotators — the one shape that reaches under the glute.',
	'Bridge': 'Hip extension with the spine long: the glutes and the front of the hip both.',
	'Seated Forward Fold': 'Hamstrings and the whole back line, breathed.',
	'Supine Twist': 'Rotation, and a quiet finish before the two minutes of savasana.',
	'Downward Dog': 'Shoulders loaded overhead, hamstrings and calves long — the whole back line at once.',
	'Puppy Pose': 'The mid-back in extension and the lats at length — the desk\'s opposite.',
	'Thread the Needle': 'Rotation through the mid-back, one side at a time — where a stiff neck and a stiff low back both start.',
	'Sphinx': 'Gentle extension for the low back, which a day of sitting never asks of it.',
	'Cow-Face Arms': 'Shoulder rotation both ways at once — one arm reaching over, the other behind.',
	'Child’s Pose, side reach': 'The lats and the side body at length; a rest that still stretches.'
};
const why = (name: string): { why?: string } => (WHY[name] ? { why: WHY[name] } : {});

const CALF_RAISE: Exercise = {
	name: 'Standing Calf Raise',
	...why('Standing Calf Raise'),
	equip: 'Calf raise machine',
	tag: 'Calves',
	kind: 'load',
	sets: 3,
	lo: 10,
	hi: 15,
	progress: { of: 'size', start: 90, inc: 10 },
	note: 'Heels all the way down, pause; all the way up, pause. Slow both ways — the tendon likes slow.'
};

const WARMUP = [
	'3–5 min easy — bike, row or a brisk walk',
	'One bodyweight set of the first lift',
	'One half-weight set of the first lift'
];

const HER_WARMUP = ['5 min easy bike', '10 bodyweight squats', '10 hip hinges', '1 light set of the first lift'];
const HER_CUE = 'Exhale through the hard part — never hold your breath.';

const EASY_RUN: Exercise = {
	name: 'Easy run',
	equip: 'Shoes',
	tag: 'Run',
	kind: 'run',
	sets: 1,
	lo: 30,
	hi: 30,
	progress: { of: 'none' },
	note: 'Conversational — able to talk in full sentences.'
};
const RUN_WARMUP: PrepItem[] = [
	{ name: 'Easy jog', minutes: 3 },
	{ name: 'High knees', seconds: 30 },
	{ name: 'Carioca', seconds: 30, each: true },
	{ name: 'Walking lunges', seconds: 45 },
	{ name: 'Leg swings', seconds: 30, each: true },
	{ name: 'A-skips', seconds: 30 }
];

/** A stretch: a hold at a fixed length (lo === hi, progress none), one set per side with ten seconds between — or one set, both sides at once. */
const HOLD = (name: string, seconds: number, note?: string, sides = true): Exercise => ({
	name,
	...why(name),
	equip: 'Mat',
	tag: 'Stretch',
	kind: 'hold',
	sets: sides ? 2 : 1,
	lo: seconds,
	hi: seconds,
	progress: { of: 'none' },
	...(sides ? { side: 'sets' as const } : {}),
	rest: 10,
	...(note ? { note } : {})
});

const GENTLE = 'A strong pull, never pain, and no bouncing.';
/** The stretch catalogue: every stretch declared once, and referenced by name from the daily stretch and every cooldown. */
export const STRETCHES: Record<string, Exercise> = {
	'Calf stretch': HOLD('Calf stretch', 45, 'Back heel down, back knee straight, lean into the wall.'),
	'Hip flexor stretch': HOLD('Hip flexor stretch', 45, 'Back knee down, tuck the tailbone, lean until the front of the hip pulls.'),
	'Hamstring stretch': HOLD('Hamstring stretch', 45, 'Heel up on a step, hinge from the hips, back flat.'),
	'Doorway chest stretch': HOLD('Doorway chest stretch', 45, 'Forearms on the frame at shoulder height; step through until the chest opens.', false),
	'Strap hamstring stretch': HOLD('Strap hamstring stretch', 60, `On your back, a towel or strap round one foot; draw the straight leg toward you, the other long on the floor. ${GENTLE}`),
	'Bent-knee calf stretch': HOLD('Bent-knee calf stretch', 45, `Hands on the wall, a short step apart, both heels down; bend the back knee and sink until the low calf pulls. ${GENTLE}`),
	'Pigeon': HOLD('Pigeon', 60, `Front shin across the mat, back leg long behind; square the hips and sink, a cushion under the front hip if it lifts. Knee complains? Lie back into the figure-4 instead. ${GENTLE}`),
	'Frog': HOLD('Frog', 60, `On the forearms, knees wide and in line with the hips, shins out to the sides; ease the hips back toward the heels. Pad the knees. ${GENTLE}`, false)
};
/** a stretch as a cooldown line: the catalogue's entry, held this long — it walks as holds and logs like one */
const stretch = (name: string, seconds = 45): Exercise => {
	const s = STRETCHES[name];
	if (!s) throw new Error(`no stretch called "${name}" in the catalogue`);
	return seconds === s.lo ? s : { ...s, lo: seconds, hi: seconds };
};
const COOLDOWN: PrepItem[] = [stretch('Calf stretch'), stretch('Hip flexor stretch'), stretch('Doorway chest stretch')];
const HER_COOLDOWN: PrepItem[] = [stretch('Hip flexor stretch', 60), stretch('Hamstring stretch', 60), stretch('Doorway chest stretch', 60)];
/** A move in a stretch flow: one clock, kept moving for its seconds — or held, a side at a time. */
const move = (name: string, seconds: number, note: string, sides = false): Exercise => {
	const { rest: _, ...ex } = HOLD(name, seconds, note, sides);
	return ex;
};
// The stretch, two ways in turn: one moves, one holds. The flow is from a yoga teacher's ten-move video (2026-12-27), less its pigeon —
// the holds have it — and its pistol and dragon squats, which are strength and balance skills at the knee's end range, not stretches.
// Range follows the minutes a muscle is stretched a week, so the holds go to the goals: hamstrings, hip flexors, the hip's rotation.
const STRETCH_FLOW: Exercise[] = [
	move('90/90 Switches', 60, 'Seated, both knees bent to 90; keep the feet where they are and roll both knees over to the other side, slowly. Hands behind you if you need them.'),
	move('Down Dog to Cobra', 60, 'Hips high and back, then roll forward and down until the hips are low and the chest is up. One breath each way.'),
	move('Lizard Pose', 45, 'A long lunge, both hands inside the front foot, back leg straight. Palms are fine; elbows to the mat when they reach.', true),
	move('Deep Squat Hold', 45, 'Feet a little wider than the hips, sit all the way down, elbows pressing the knees out. Heels lift? A rolled towel under them.'),
	move('Deep Squat Twist', 60, 'Stay down in the squat, one hand on the floor; the other arm reaches to the ceiling and the eyes follow. Change arms each breath.'),
	move('Side Lunge Shift', 60, 'Feet very wide; sit into one leg, the other straight, then shift across. Hands on the floor take the weight off.'),
	move('Crab Reach', 60, 'Hands and feet down, belly up; lift the hips and send one arm up and over. Lower, change arms. Too much? Just lift the hips.')
];
const STRETCH_HOLDS: Exercise[] = [stretch('Strap hamstring stretch', 90), stretch('Hip flexor stretch', 90), stretch('Pigeon', 60), stretch('Frog', 60), stretch('Doorway chest stretch', 60)];
// the strap stretch first: after a run the hamstrings are warm, which is when it pays
const RUN_COOLDOWN: PrepItem[] = [{ name: 'Walk', minutes: 3 }, stretch('Strap hamstring stretch', 60), stretch('Calf stretch'), stretch('Bent-knee calf stretch'), stretch('Hip flexor stretch')];

const BREATH = 6; // seconds a breath is counted as in a flow: a slow inhale and a slow exhale
/** A pose in a flow: held for so many breaths, both sides back to back when `sides` — its note opens with the count, which the floor shows as the cue. */
const pose = (name: string, tag: string, breaths: number, note: string, sides = false): Exercise => ({
	name,
	...why(name),
	equip: 'Mat',
	tag,
	kind: 'hold',
	sets: sides ? 2 : 1,
	lo: breaths * BREATH,
	hi: breaths * BREATH,
	progress: { of: 'none' },
	...(sides ? { side: 'sets' as const } : {}),
	note: `${breaths} breaths${sides ? ' a side' : ''}. ${note}`
});
const YOGA_CUE = 'One breath, one movement — the clock moves you on.';
const FLOW_WARMUP: PrepItem[] = [
	{ name: 'Cat–Cow', seconds: 60 },
	{ name: 'Downward Dog', seconds: 5 * BREATH },
	...Array.from({ length: 3 }, () => ({ name: 'Sun Salutation A', seconds: 60 })),
	...Array.from({ length: 2 }, () => ({ name: 'Sun Salutation B', seconds: 90 }))
];
const SAVASANA: PrepItem[] = [{ name: 'Savasana', minutes: 3 }];
const SUPINE_TWIST = pose('Supine Twist', 'Spine', 5, 'On your back, drop both knees to one side; the shoulders stay on the floor. Look the other way if the neck likes it.', true);
const WARRIOR_II = pose('Warrior II', 'Lunge', 5, 'Front knee bent over the ankle, back leg straight, arms out in a T. Hips open to the side.', true);
const CHAIR = pose('Chair Pose', 'Squat', 5, 'Sit back as if into a chair, arms up in line with the torso; weight in the heels.');
const SIDE_PLANK: Exercise = {
	name: 'Side Plank',
	...why('Side Plank'),
	equip: 'Mat',
	tag: 'Core',
	kind: 'hold',
	sets: 2,
	lo: 20,
	hi: 45,
	progress: { of: 'time', inc: 5 },
	side: 'sets',
	note: 'Elbow under the shoulder, hips lifted in one straight line. Knees bent and stacked to start, feet stacked once that’s easy; breathe. At 45 s: top knee onto a bench or a chair — the Copenhagen.'
};

const BW_REST = 45;
/** A bodyweight movement that progresses by variant: every set at `hi` → the next rung, reps back to `lo`. */
const ladder = (name: string, equip: string, tag: string, sets: number, lo: number, hi: number, rungs: string[], note: string, each = false): Exercise => ({
	name,
	...why(name),
	equip,
	tag,
	kind: 'reps',
	sets,
	lo,
	hi,
	progress: { of: 'variant', ladder: rungs },
	...(each ? { side: 'reps' as const } : {}),
	rest: BW_REST,
	note
});
const PUSH_UP = ladder('Push-up', 'Floor', 'Horiz. push', 3, 8, 15, ['Incline push-up', 'Push-up', 'Decline push-up', 'Archer push-up'],
	'Hands under the shoulders, body in one line, chest to a fist off the floor. Start with the hands on a step or a counter; the floor is the second rung.');
const SPLIT_SQUAT = ladder('Split Squat', 'Floor', 'Squat', 3, 8, 12, ['Split squat', 'Rear-foot-elevated split squat', 'Paused split squat', '1½-rep split squat'],
	'Long stance, front shin upright, rear knee to a fist off the floor. All the reps on one leg, then the other — weaker leg first, and log its count.', true);
const DEAD_BUG: Exercise = {
	name: 'Dead Bug',
	...why('Dead Bug'),
	equip: 'Mat',
	tag: 'Core',
	kind: 'reps',
	sets: 3,
	lo: 8,
	hi: 12,
	progress: { of: 'count' },
	side: 'reps',
	note: 'Low back pressed down; lower the opposite arm and leg slowly, breathing out. Alternate sides — the count is each side’s. Too hard? Tap the heels down. Easy at 12? Take 3 seconds to lower.'
};
const BAND_FACE_PULL: Exercise = {
	name: 'Band Face Pull',
	...why('Band Face Pull'),
	equip: 'Tube band, anchored',
	tag: 'Rear delt / ER',
	kind: 'reps',
	sets: 2,
	lo: 12,
	hi: 20,
	progress: { of: 'count' },
	note: 'Pull the band to your ears, elbows high and wide, thumbs back. Anchor the tube at face height (a post, or the door anchor) and step back until it’s taut with the arms straight. At 20 clean: a step back, or a heavier tube.'
};
const BAND_ROW: Exercise = {
	name: 'Band Row',
	...why('Band Row'),
	equip: 'Tube band',
	tag: 'Horiz. pull',
	kind: 'reps',
	sets: 3,
	lo: 12,
	hi: 20,
	progress: { of: 'count' },
	rest: BW_REST,
	note: 'Sit tall, legs long, the band round the soles; row the handles to the ribs, elbows close, and squeeze. No band? Skip it — the rest stands without it. At 20 clean: hold the band shorter, or a heavier one.'
};

/** Lift-only programmes, upserted into ledger_plans on boot; new ones are added at the table. */
export const DEFAULT_PROGRAMMES: Plan[] = [
	{
		id: 'ab-fullbody-v1',
		name: 'Full Body, Twice a Week',
		description:
			'Two gym days, five exercises each. Both days work legs, a push and a pull, so every major muscle gets trained twice a week and a missed day costs little.',
		schedule: 'Lift twice a week, a day or more apart',
		rest: 90,
		cooldown: COOLDOWN,
		cycles: [{ id: 'lift', title: 'Strength', routines: ['A', 'B'], target: 2 }],
		routineInfo: {
			A: { title: 'Gym A: Squat & Row', discipline: 'lift', desc: 'Goblet squat · chest press · seated row · calf raise · plank', warmup: WARMUP },
			B: { title: 'Gym B: Deadlift & Pulldown', discipline: 'lift', desc: 'Romanian deadlift · shoulder press · lat pulldown · lunge · Copenhagen side plank', warmup: WARMUP }
		},
		routines: {
			A: [
				{ name: 'Goblet Squat', ...why('Goblet Squat'), equip: 'Kettlebell / Dumbbell', tag: 'Squat', kind: 'load', sets: 3, lo: 6, hi: 12, progress: { of: 'size', start: 35, inc: 5, rack: 'dumbbell' }, note: 'Bell at the chest, elbows down; sit between the knees, chest tall. As deep as the back stays flat, knees out over the toes. Stand by pushing the floor away.' },
				{ name: 'Chest Press', ...why('Chest Press'), equip: 'Chest press machine (on a multi-press: arm flat)', tag: 'Horiz. push', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 45, inc: 5 }, note: 'Handles at mid-chest, shoulder blades back; press to nearly straight. Lower until the handles reach the chest, blades on the pad. Set the seat so they start level with mid-chest.' },
				{ name: 'Seated Row', ...why('Seated Row'), equip: 'Seated cable row, V-handle', tag: 'Horiz. pull', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 65, inc: 10 }, note: 'Sit tall, elbows back along the ribs, squeeze the shoulder blades. Stay still — no rocking — and let the arms straighten fully between reps.' },
				CALF_RAISE,
				{ name: 'Long-Lever Plank', ...why('Long-Lever Plank'), equip: 'Mat', tag: 'Core', kind: 'hold', sets: 3, lo: 10, hi: 20, progress: { of: 'time', inc: 5 }, note: 'Plank with the elbows a palm past the shoulders; glutes tight, ribs down. Hard and short — 10–20 s. At 20 s on all three: feet up on a bench.' }
			],
			B: [
				{ name: 'Romanian Deadlift', ...why('Romanian Deadlift'), equip: 'Dumbbells', tag: 'Hinge', kind: 'load', sets: 3, lo: 6, hi: 12, progress: { of: 'size', start: 40, inc: 5, rack: 'dumbbell', each: true }, note: 'Push the hips back with soft knees; the bells slide down the thighs. Bend the knees once at the start and keep them there. Stop when the hamstrings pull or the back would round.' },
				{ name: 'Shoulder Press', ...why('Shoulder Press'), equip: 'Shoulder press machine (on a multi-press: arm overhead)', tag: 'Vert. push', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 30, inc: 5 }, note: 'Press up from the shoulders without shrugging; ribs down, no arching. Set the seat so the handles start at shoulder height, elbows slightly forward.' },
				{ name: 'Lat Pulldown', ...why('Lat Pulldown'), equip: 'Pulldown machine', tag: 'Vert. pull', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 65, inc: 10 }, note: 'Chest up, drive the elbows down, bar to the upper chest. A slight lean back; the bar passes in front of the face. Let it rise slowly to a full stretch.' },
				{ name: 'DB Reverse Lunge', ...why('DB Reverse Lunge'), equip: 'Dumbbells', tag: 'Lunge', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 20, inc: 5, rack: 'dumbbell', each: true }, side: 'reps', note: 'Long step back, front shin upright, drive up through the front heel. All the reps on one leg, then the other — weaker leg first, and log its count.' },
				{ name: 'Copenhagen Plank', ...why('Copenhagen Plank'), equip: 'Bench', tag: 'Core / adductors', kind: 'reps', sets: 2, lo: 5, hi: 15, progress: { of: 'count' }, side: 'sets', note: 'Side plank with the top knee on a bench, bottom leg lifting to meet it. One rep is a lift and a lower. At 15 clean, straighten the top leg.' }
			]
		}
	},
	{
		id: 'her-12-v1',
		name: 'Full Range of Motion',
		description:
			'Deep-ROM lifts at moderate reps — strength through the whole range, mobility you can load. Get Low · Bridge Club. Dosed for visible change at three days a week.',
		schedule: 'Lift Mon / Thu (+ Sat when it fits)',
		rest: 60,
		cooldown: HER_COOLDOWN,
		cue: HER_CUE,
		cycles: [{ id: 'lift', title: 'Strength', routines: ['1', '2'], target: 2 }],
		routineInfo: {
			'1': { title: 'Get Low', discipline: 'lift', desc: 'Deep squat · hinge · push · pull · rear delt · core', warmup: HER_WARMUP },
			'2': { title: 'Bridge Club', discipline: 'lift', desc: 'Lunge · curl · press · row · bridge · calves · core', warmup: HER_WARMUP }
		},
		routines: {
			'1': [
				{ name: 'Deep Goblet Squat', ...why('Deep Goblet Squat'), equip: 'One dumbbell (plate under heels optional)', tag: 'Squat', kind: 'load', sets: 3, lo: 8, hi: 15, progress: { of: 'size', start: 20, inc: 5, rack: 'dumbbell' }, note: 'Bell at the chest; sit deep until the elbows brush the knees. Stop if the heels rise or the tailbone tucks — a plate under the heels helps.' },
				{ name: 'Romanian Deadlift', ...why('Romanian Deadlift'), equip: 'Two dumbbells', tag: 'Hinge', kind: 'load', sets: 3, lo: 8, hi: 15, progress: { of: 'size', start: 15, inc: 5, rack: 'dumbbell', each: true }, note: 'Push the hips back with soft knees; the bells slide down the thighs. Bend the knees once at the start and keep them there. Stop when the hamstrings pull or the back would round.' },
				{ name: 'Chest Press', ...why('Chest Press'), equip: 'Chest press machine (on a multi-press: arm flat)', tag: 'Horiz. push', kind: 'load', sets: 3, lo: 6, hi: 15, progress: { of: 'size', start: 20, inc: 5 }, note: 'Handles at mid-chest, shoulder blades back; press to nearly straight. Lower until the handles reach the chest. Feet flat — on a step if they don’t reach the floor.' },
				{ name: 'Lat Pulldown', ...why('Lat Pulldown'), equip: 'Pulldown machine', tag: 'Vert. pull', kind: 'load', sets: 3, lo: 8, hi: 15, progress: { of: 'size', start: 40, inc: 5 }, note: 'Chest up, drive the elbows down, bar to the upper chest. Thigh pad snug so the hips can’t lift; the bar passes in front of the face. Let it rise slowly to a full stretch.' },
				BAND_FACE_PULL,
				DEAD_BUG
			],
			'2': [
				{ name: 'DB Reverse Lunge', ...why('DB Reverse Lunge'), equip: 'Two dumbbells (bodyweight first session)', tag: 'Lunge', kind: 'load', sets: 3, lo: 8, hi: 15, progress: { of: 'size', start: 10, inc: 5, rack: 'dumbbell', each: true }, side: 'reps', note: 'Long step back, front shin upright, drive up through the front heel. All the reps on one leg, then the other — weaker leg first, and log its count. First session: no bells.' },
				{ name: 'Leg Curl', ...why('Leg Curl'), equip: 'Seated leg curl (lying is fine)', tag: 'Hamstrings', kind: 'load', sets: 3, lo: 10, hi: 15, progress: { of: 'size', start: 40, inc: 5 }, note: 'Full curl, pause, then slowly back; hips stay pinned. Knee in line with the machine’s pivot, pad just above the ankle. Seated if there’s a choice — hamstrings grow more trained long.' },
				{ name: 'Shoulder Press', ...why('Shoulder Press'), equip: 'Shoulder press machine (on a multi-press: arm overhead)', tag: 'Vert. push', kind: 'load', sets: 3, lo: 6, hi: 15, progress: { of: 'size', start: 15, inc: 5 }, note: 'Press up from the shoulders without shrugging; ribs down, no arching. If you have to shrug to reach the handles, raise the seat.' },
				{ name: 'Seated Row', ...why('Seated Row'), equip: 'Seated cable row, V-handle', tag: 'Horiz. pull', kind: 'load', sets: 3, lo: 8, hi: 15, progress: { of: 'size', start: 40, inc: 5 }, note: 'Sit tall, elbows back along the ribs, squeeze the shoulder blades. Feet on the plates; let the arms straighten fully between reps without rocking.' },
				{ name: 'DB Glute Bridge', ...why('DB Glute Bridge'), equip: 'One dumbbell + folded mat as a pad', tag: 'Hip ext.', kind: 'load', sets: 3, lo: 10, hi: 15, progress: { of: 'size', start: 25, inc: 5, rack: 'dumbbell' }, note: 'Bell across the hips; drive them up level, squeeze, pause, lower. Pad the bell with a folded mat; chin tucked, ribs down. Easy at 35? Shoulders up on a bench.' },
				{ ...CALF_RAISE, progress: { of: 'size', start: 50, inc: 10 } },
				SIDE_PLANK
			]
		}
	}
];

/** Shared cycles with their routines, on or off per person. */
export const BLOCKS: Block[] = [
	{
		id: 'yoga',		cycle: { id: 'yoga', title: 'Yoga', routines: ['hips', 'spine'], target: 1, class: 'studio' },
		routineInfo: {
			hips: { title: 'Yoga at home: Hips', discipline: 'yoga', rare: true, desc: 'A guided flow · sun salutations · lunge · warrior · hips · a twist', flow: true, warmup: FLOW_WARMUP, cooldown: SAVASANA, cue: YOGA_CUE },
			spine: { title: 'Yoga at home: Back & Shoulders', discipline: 'yoga', rare: true, desc: 'A guided flow · sun salutations · warrior · shoulders · spine · a twist', flow: true, warmup: FLOW_WARMUP, cooldown: SAVASANA, cue: YOGA_CUE },
			studio: { title: 'Yoga class', discipline: 'yoga', desc: 'Vinyasa, or any class at the studio — just the time' },
			sculpt: { title: 'Yoga sculpt class', discipline: 'yoga', rare: true, desc: 'Yoga sculpt — the flow with light weights; just the time' }
		},
		routines: {
			hips: [
				pose('Low Lunge', 'Hip flexor', 5, 'Back knee down, front knee over the ankle; sink the hips forward, torso tall, arms up.', true),
				WARRIOR_II,
				CHAIR,
				pose('Half Splits', 'Hamstrings', 5, 'Hips back over the back knee, front leg straight, toes up; fold over it with a flat back.', true),
				pose('Pigeon', 'Hip', 8, 'Front shin across the mat, back leg long; sink the hips square. Knee complains? Lie back and cross the ankle over the other knee.', true),
				pose('Bridge', 'Hip ext.', 5, 'On your back, feet flat and close; lift the hips in line with the knees, glutes on, ribs down.'),
				pose('Seated Forward Fold', 'Hamstrings', 8, 'Legs long, fold forward from the hips, knees bent as much as you need.'),
				SUPINE_TWIST
			],
			spine: [
				WARRIOR_II,
				CHAIR,
				pose('Puppy Pose', 'Thoracic', 6, 'Hips over the knees, walk the hands forward and let the chest sink, forehead down.'),
				pose('Thread the Needle', 'Thoracic', 5, 'From all fours, thread one arm under until that shoulder rests on the mat; hips over the knees.', true),
				pose('Sphinx', 'Low back', 6, 'Face down, propped on the forearms, elbows under the shoulders; let the low back soften.'),
				pose('Forearm Plank', 'Core', 5, 'Forearms down, one line from ear to heel, ribs pulled down; keep breathing.'),
				pose('Cow-Face Arms', 'Shoulders', 5, 'One hand down the back from above, the other up from below; a strap or a towel bridges the gap.', true),
				pose('Child’s Pose, side reach', 'Lats', 5, 'Hips on the heels, both hands walked to one side; breathe into the other.', true),
				SUPINE_TWIST
			]
		}
	},
	{
		// `S` is the key every stretch session before the turn was stamped with; the long holds are nearest what they held
		id: 'mob',
		cycle: { id: 'mob', title: 'Stretch', routines: ['flow', 'S'], target: 2 },
		routineInfo: {
			flow: { title: 'Stretch: Moving Flow', discipline: 'mobility', desc: 'Hip switches · down dog to cobra · lizard · deep squat · side lunge · crab reach', flow: true, warmup: [], cooldown: [] },
			S: { title: 'Stretch: Long Holds', discipline: 'mobility', desc: 'Hamstrings · hip flexors · pigeon · frog · chest', warmup: [], cooldown: [] }
		},
		routines: {
			flow: STRETCH_FLOW,
			S: STRETCH_HOLDS
		}
	},
	{
		// still `run`: the switch and the goals in the stream are under that name
		id: 'run',
		cycle: { id: 'run', title: 'Cardio', routines: ['run', 'boxing'], target: 2 },
		routineInfo: {
			run: { title: 'Easy run', discipline: 'run', desc: 'Drills · an easy run you could talk through · a walk down', warmup: RUN_WARMUP, cooldown: RUN_COOLDOWN },
			boxing: { title: 'Boxing class', discipline: 'box', desc: 'A class, bag work or pads — just the time' }
		},
		routines: { run: [EASY_RUN] }
	}
];

/** Strength's other half: a short workout at home, pooled with the gym — a share of none until a goal gives it one — and the classes that pay strength elsewhere, logged by their length. Never switched: it goes wherever strength goes. */
export const FLOOR: Routines = {
	cycle: { id: 'floor', title: 'Home', routines: ['home'], target: 0, standsInFor: 'lift' },
	routineInfo: {
		// one warm-up line and no cooldown: it is meant to follow a run or lead into yoga, and to stay about ten minutes of work
		home: { title: 'Home: Push-ups, Squats & Rows', discipline: 'bodyweight', desc: 'Three moves, no gym · good after a run or before yoga', warmup: [{ name: 'Bodyweight squats', reps: 10 }], cooldown: [] },
		strength: { title: 'Strength class', discipline: 'lift', rare: true, desc: 'Any strength class — just the time' },
		climb: { title: 'Climbing', discipline: 'bodyweight', rare: true, desc: 'Bouldering, the wall or an intro class — just the time' },
		aerial: { title: 'Aerial class', discipline: 'bodyweight', rare: true, desc: 'Silks, hoop or trapeze — just the time' },
		// off the menu 2026-12-28: the names stay, so the sessions logged under them keep theirs
		invicta: { title: 'Invicta', discipline: 'bodyweight', levels: [3, 5, 7], retired: true },
		'back-in-action': { title: 'Back in Action', discipline: 'bodyweight', levels: [3, 5, 7], retired: true },
		giant: { title: 'The Giant', discipline: 'bodyweight', retired: true },
		bands: { title: 'Band & Hinge', discipline: 'bodyweight', retired: true },
		orc: { title: 'Orc', discipline: 'bodyweight', levels: [3, 5, 7], retired: true },
		darebee: { title: 'Darebee workout', discipline: 'bodyweight', retired: true },
		chest: { title: 'Back, Chest & Hips', discipline: 'mobility', retired: true }
	},
	routines: { home: [PUSH_UP, SPLIT_SQUAT, BAND_ROW] }
};

/** A programme with every practice on — for reading what a routine IS, whatever this person has switched. */
export const wholePlan = (programme: Plan): Plan => composePlan(programme, BLOCKS, FLOOR, PRACTICES);

/** Every programme, whole — the catalogue, for tests and for anything that needs every exercise. */
export const SHIPPED_PLANS: Plan[] = DEFAULT_PROGRAMMES.map(wholePlan);
