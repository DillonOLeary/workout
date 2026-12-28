import { PRACTICES, composePlan, type Block, type Exercise, type Plan, type PrepItem, type Routines } from './plan';

/** What each exercise works and why it is in the plan, in plain words — behind "more" on the floor. */
const WHY: Record<string, string> = {
	'Goblet Squat': 'Thighs and glutes, with the back kept upright by the weight in front. If a week has one leg exercise, it is this one.',
	'Romanian Deadlift': 'Hamstrings and glutes, worked while they are stretched. Running leans on them and squats mostly miss them.',
	'Shoulder Press': 'Shoulders and triceps, pressing overhead — the direction the chest press doesn\'t cover.',
	'Seated Row': 'Upper back and biceps. It balances the pressing and is the best answer to a day at a desk.',
	'Long-Lever Plank': 'The front of the core. Elbows further forward make it about twice the work of a normal plank, so it stays short.',
	'DB Reverse Lunge': 'One leg at a time: the front leg\'s glute and thigh, plus balance. Stepping back is easier on the knee than stepping forward.',
	'Chest Press': 'Chest, shoulders and triceps, with the machine doing the balancing.',
	'Lat Pulldown': 'The big muscles down the sides of the back, and grip. It pairs with the overhead press.',
	'DB Glute Bridge': 'Glutes, with the hamstrings mostly out of the way.',
	'Standing Calf Raise': 'Calves take more force in running than any other muscle, and stronger ones make running cheaper.',
	'Deep Goblet Squat': 'Thighs and glutes through the whole range. Lifting deep improves how far you can move about as well as stretching does.',
	'Band Face Pull': 'The back of the shoulders and the small muscles that keep them healthy — the ones pressing forgets.',
	'Leg Curl': 'Hamstrings, bending the knee. Seated beats lying: they grow more when trained stretched.',
	'Copenhagen Plank': 'Inner thighs and the side of the core. It is the exercise with the best evidence against groin strains.',
	'Dead Bug': 'Deep core: the low back learns to stay put while the arms and legs move.',
	'Side Plank': 'The side of the core, which keeps the hips level when you walk, run and carry.',
	'Push-up': 'Chest, shoulders and triceps with no gym. Done close to your limit it builds as much as a bench press.',
	'Split Squat': 'Thighs and glutes, one leg at a time, so bodyweight is enough to be hard.',
	'Band Row': 'Upper back and biceps — the seated row, wherever a band goes.',
	'Calf stretch': 'The upper calf, which running and calf raises both tighten.',
	'Hip flexor stretch': 'The front of the hip, short from sitting and running. Length here lets the glute finish a stride.',
	'Hamstring stretch': 'The back of the thigh, which the deadlift and running both load.',
	'Doorway chest stretch': 'The chest and the front of the shoulders, which pressing, boxing and a desk all round forward.',
	'Strap hamstring stretch': 'The back of the thigh, with the floor holding the low back still so only the hamstring stretches.',
	'Bent-knee calf stretch': 'The lower calf and the ankle. Bending the knee takes the upper calf out of it.',
	'Frog': 'The inner thighs and groin — what wide-legged poses ask for.',
	'90/90 Switches': 'Turning the hips in and out under control: what sitting cross-legged is made of, and nothing else in the week asks for it.',
	'Down Dog to Cobra': 'The whole back of the body, then the whole front. A good way to find out what is stiff today.',
	'Lizard Pose': 'The front of the back hip and the groin of the front one, at once.',
	'Deep Squat Hold': 'Ankles, knees and hips all at the end of their bend, with your own weight doing the work.',
	'Deep Squat Twist': 'The upper back, turning while the hips stay low. A desk takes this one first.',
	'Side Lunge Shift': 'Inner thighs and hamstrings, side to side — the direction running never goes.',
	'Crab Reach': 'Chest, shoulders and the front of the hips, all opened together — the opposite of a chair.',
	'Low Lunge': 'The front of the back hip, short from sitting and running.',
	'Half Splits': 'The front leg\'s hamstring, one side at a time.',
	'Chair Pose': 'Thighs and glutes: a squat you hold.',
	'Warrior II': 'Legs, hips and shoulders together: strength, balance and an open hip in one shape.',
	'Pigeon': 'The deep muscles under the glute that turn the hip.',
	'Bridge': 'Glutes working while the front of the hips opens.',
	'Seated Forward Fold': 'The hamstrings and the whole length of the back.',
	'Supine Twist': 'The spine turning with no weight on it, before the rest at the end.',
	'Downward Dog': 'Shoulders, hamstrings and calves, all long at once.',
	'Puppy Pose': 'The upper back and the sides of the back — the opposite of hunching.',
	'Thread the Needle': 'The upper back, turning one side at a time. Stiffness here shows up as a stiff neck.',
	'Sphinx': 'The low back, bending gently backward for once.',
	'Cow-Face Arms': 'Both ways a shoulder turns, at once: one arm from above, the other from below.',
	'Child’s Pose, side reach': 'The side of the back, from the hip to the armpit. A rest that still stretches.',
	'Forearm Plank': 'The front of the core, holding the body in one line.',
	'Easy run': 'Most of what running gives you comes from running slowly, and slow is what you can repeat.'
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
	note: 'Rise all the way up, pause; lower the heels all the way down, pause. Slow both ways.'
};

const EASE_IN = 'Easy enough to talk; stop when you feel warm.';
/** The gym warm-up: a few easy minutes, then the day's first lift twice, lighter — the figure shows the lift. */
const gymWarmup = (lift: string): PrepItem[] => [
	{ name: 'Easy start', text: '3–5 min easy: bike, row or a brisk walk', note: EASE_IN },
	{ name: lift, text: `${lift} × 10, no weight`, note: 'Slow, and a little deeper each time.' },
	{ name: lift, text: `${lift} × 8, half the weight`, note: 'About half of what set 1 will be.' }
];
const herWarmup = (lift: string): PrepItem[] => [
	{ name: 'Easy start', text: '5 min easy: bike or a brisk walk', note: EASE_IN },
	{ name: 'Bodyweight squats', reps: 10, note: 'Feet a little wider than the hips; sit down between the knees.' },
	{ name: 'Hip hinges', reps: 10, note: 'Hands on the hips, knees soft; push the hips straight back, then stand tall.' },
	{ name: lift, text: `${lift} × 8, light`, note: 'About half of what set 1 will be.' }
];
const HER_CUE = 'Exhale through the hard part — never hold your breath.';

const EASY_RUN: Exercise = {
	name: 'Easy run',
	...why('Easy run'),
	equip: 'Shoes',
	tag: 'Run',
	kind: 'run',
	sets: 1,
	lo: 30,
	hi: 30,
	progress: { of: 'none' },
	note: 'Slow enough to talk in full sentences; if you can’t, walk a minute.'
};
const RUN_WARMUP: PrepItem[] = [
	{ name: 'Easy jog', minutes: 3, note: 'Barely faster than a walk.' },
	{ name: 'High knees', seconds: 30, note: 'Quick small steps, knees up to hip height, landing on the balls of the feet.' },
	{ name: 'Carioca', seconds: 30, each: true, note: 'Travel sideways: one foot crosses in front, then behind. Hips turn, shoulders don’t.' },
	{ name: 'Walking lunges', seconds: 45, note: 'Long steps forward, back knee nearly to the ground, chest up.' },
	{ name: 'Leg swings', seconds: 30, each: true, note: 'Hold on to something; swing one leg forward and back, loose, standing tall.' },
	{ name: 'A-skips', seconds: 30, note: 'Skipping with a high knee: drive one up, hop on the other foot, switch.' }
];

/** What a stretch or a pose needs besides a mat. */
const GEAR: Record<string, string> = {
	'Calf stretch': 'A wall',
	'Bent-knee calf stretch': 'A wall',
	'Hamstring stretch': 'A step or a bench',
	'Doorway chest stretch': 'A doorway or a squat rack',
	'Strap hamstring stretch': 'A mat and a strap or towel',
	'Frog': 'A mat, and padding for the knees',
	'Cow-Face Arms': 'A strap or towel, if the hands don’t meet'
};

/** A stretch: a hold at a fixed length (lo === hi, progress none), one set per side with ten seconds between — or one set, both sides at once. */
const HOLD = (name: string, seconds: number, note?: string, sides = true): Exercise => ({
	name,
	...why(name),
	equip: GEAR[name] ?? 'Mat',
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
	'Calf stretch': HOLD('Calf stretch', 45, `Hands on the wall, one leg back with the heel down and the knee straight; lean in. You should feel it high in the back calf. ${GENTLE}`),
	'Hip flexor stretch': HOLD('Hip flexor stretch', 45, `Kneel on one knee, tuck your tailbone under, then glide the hips forward. You should feel it at the front of the kneeling hip, not in the low back. ${GENTLE}`),
	'Hamstring stretch': HOLD('Hamstring stretch', 45, `One heel up on a step, leg straight; tip forward from the hips with a flat back. ${GENTLE}`),
	'Doorway chest stretch': HOLD('Doorway chest stretch', 45, `Forearms on the door frame, elbows at shoulder height; step one foot through and let the chest go forward. ${GENTLE}`, false),
	'Strap hamstring stretch': HOLD('Strap hamstring stretch', 60, `Lie on your back, strap round one foot, and draw that leg up straight; the other stays long on the floor. A slightly bent knee is fine. ${GENTLE}`),
	'Bent-knee calf stretch': HOLD('Bent-knee calf stretch', 45, `Hands on the wall, one foot a short step back; bend both knees and keep both heels down. You should feel it low, near the Achilles. ${GENTLE}`),
	'Pigeon': HOLD('Pigeon', 60, `Front shin across the mat, back leg long behind you; sink the hips and fold forward over the shin. A cushion under the front hip helps if it lifts. Knee complains? Lie on your back instead, ankle over the other knee, and pull the legs in. ${GENTLE}`),
	'Frog': HOLD('Frog', 60, `On your forearms, knees wide, shins pointing back; ease the hips back toward the heels. ${GENTLE}`, false)
};
/** a stretch as a cooldown line: the catalogue's entry, held this long — it walks as holds and logs like one */
const stretch = (name: string, seconds = 45): Exercise => {
	const s = STRETCHES[name];
	if (!s) throw new Error(`no stretch called "${name}" in the catalogue`);
	return seconds === s.lo ? s : { ...s, lo: seconds, hi: seconds };
};
const COOLDOWN: PrepItem[] = [stretch('Calf stretch'), stretch('Hip flexor stretch'), stretch('Doorway chest stretch')];
const HER_COOLDOWN: PrepItem[] = [stretch('Hip flexor stretch', 60), stretch('Hamstring stretch', 60), stretch('Doorway chest stretch', 60)];
/** A pose in the stretch flow: one clock, no rest after it — held, a side at a time if it has sides. */
const still = (name: string, seconds: number, note: string, sides = false): Exercise => {
	const { rest: _, ...ex } = HOLD(name, seconds, note, sides);
	return ex;
};
/** A move in the stretch flow: kept going for its seconds. */
const move = (name: string, seconds: number, note: string): Exercise => ({ ...still(name, seconds, note), moves: true });
// The stretch, two ways in turn: one moves, one holds. The flow is from a yoga teacher's ten-move video (2026-12-27), less its pigeon —
// the holds have it — and its pistol and dragon squats, which are strength and balance skills at the knee's end range, not stretches.
// Range follows the minutes a muscle is stretched a week, so the holds go to the goals: hamstrings, hip flexors, the hip's rotation.
const STRETCH_FLOW: Exercise[] = [
	move('90/90 Switches', 60, 'Sit leaning back on your hands, knees bent, feet wide; drop both knees to one side, then over to the other. Slowly, and the feet stay where they are. Easier: smaller. Harder: no hands.'),
	move('Down Dog to Cobra', 60, 'Hips high in downward dog, then roll forward until the hips are low and the chest is up; breathe out going back. One breath each way. Knees can touch down in the low part.'),
	still('Lizard Pose', 45, 'A long lunge with both hands inside the front foot; let the hips sink. Elbows to the mat if they reach, back knee down if you need it.', true),
	still('Deep Squat Hold', 45, 'Feet a little wider than the hips, sit all the way down, elbows pressing the knees apart. Heels lift? Roll a towel under them, or hold on to something.'),
	move('Deep Squat Twist', 60, 'Stay low in the squat, one hand down; reach the other arm to the ceiling, and change arms each breath. Let the eyes follow the hand.'),
	move('Side Lunge Shift', 60, 'Feet very wide; sit into one leg with the other straight, then shift across to the other side. Hands on the floor take some of the weight.'),
	move('Crab Reach', 60, 'Sit with hands behind you and feet flat; lift the hips, reach one arm up and over, lower, change arms. Too much? Just lift the hips.')
];
const STRETCH_HOLDS: Exercise[] = [stretch('Strap hamstring stretch', 90), stretch('Hip flexor stretch', 90), stretch('Pigeon', 60), stretch('Frog', 60), stretch('Doorway chest stretch', 60)];
// the strap stretch first: after a run the hamstrings are warm, which is when it pays
const RUN_COOLDOWN: PrepItem[] = [{ name: 'Walk', minutes: 3, note: 'Slow down until your breath is back to normal.' }, stretch('Strap hamstring stretch', 60), stretch('Calf stretch'), stretch('Bent-knee calf stretch'), stretch('Hip flexor stretch')];

const BREATH = 6; // seconds a breath is counted as in a flow: a slow inhale and a slow exhale
/** A pose in a flow: held for so many breaths, both sides back to back when `sides` — its note ends with the count, because the floor shows the first sentence and that has to say what to do. */
const pose = (name: string, tag: string, breaths: number, note: string, sides = false): Exercise => ({
	name,
	...why(name),
	equip: GEAR[name] ?? 'Mat',
	tag,
	kind: 'hold',
	sets: sides ? 2 : 1,
	lo: breaths * BREATH,
	hi: breaths * BREATH,
	progress: { of: 'none' },
	...(sides ? { side: 'sets' as const } : {}),
	note: `${note} ${breaths} slow breaths${sides ? ' on each side' : ''}.`
});
const YOGA_CUE = 'One breath, one movement. The clock moves you on.';
const FLOW_WARMUP: PrepItem[] = [
	{ name: 'Cat–Cow', seconds: 60, note: 'On hands and knees: breathe in and let the belly drop, breathe out and round the back.' },
	{ name: 'Downward Dog', seconds: 5 * BREATH, note: 'Hands and feet down, hips high and back; bend the knees if the back rounds.' },
	...Array.from({ length: 3 }, () => ({ name: 'Sun Salutation A', seconds: 60, note: 'Reach up, fold, step back to a plank, lower, lift the chest, downward dog; step in, fold, stand.' })),
	...Array.from({ length: 2 }, () => ({ name: 'Sun Salutation B', seconds: 90, note: 'The same round, starting from chair pose, with a warrior on each side after downward dog.' }))
];
const SAVASANA: PrepItem[] = [{ name: 'Savasana', minutes: 3, note: 'Flat on your back, eyes closed, nothing to do.' }];
const SUPINE_TWIST = pose('Supine Twist', 'Spine', 5, 'On your back, arms wide, drop both knees to one side; the shoulders stay on the floor. Look the other way if the neck likes it.', true);
const WARRIOR_II = pose('Warrior II', 'Lunge', 5, 'Feet wide, front knee bent over its ankle, back leg straight, arms out in a T. Hips and chest face the side; look over the front hand.', true);
const CHAIR = pose('Chair Pose', 'Squat', 5, 'Feet together, sit back as if into a chair, arms up; weight in the heels.');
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
	note: 'On one forearm, elbow under the shoulder, hips up in one straight line. Too hard? Bend the knees and hold from there. Keep breathing. Easy at 45 s? Put the top knee on a bench: that is the Copenhagen plank.'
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
	'Hands under the shoulders, body in one line; lower until the chest is a fist off the floor. For the incline version put the hands on a step or a counter. Elbows point back at an angle, not straight out.');
const SPLIT_SQUAT = ladder('Split Squat', 'Floor', 'Squat', 3, 8, 12, ['Split squat', 'Rear-foot-elevated split squat', 'Paused split squat', '1½-rep split squat'],
	'One foot far in front of the other; drop straight down until the back knee nearly touches, then stand. Front heel stays down. All the reps on one leg, then the other: weaker leg first, and log its count.', true);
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
	note: 'On your back, arms and knees up; lower one arm and the opposite leg, then switch. The low back stays pressed into the floor; breathe out as you lower. The count is for each side. Too hard? Just tap the heels down. Easy at 12? Take 3 seconds to lower.'
};
const BAND_FACE_PULL: Exercise = {
	name: 'Band Face Pull',
	...why('Band Face Pull'),
	equip: 'Resistance band, fixed at face height',
	tag: 'Rear delt / ER',
	kind: 'reps',
	sets: 2,
	lo: 12,
	hi: 20,
	progress: { of: 'count' },
	note: 'Pull the band toward your face, elbows high and wide, thumbs pointing back. Fix the band at face height, on a post or a door anchor, and step back until it is tight with the arms straight. Easy at 20? Step back, or take a heavier band.'
};
const BAND_ROW: Exercise = {
	name: 'Band Row',
	...why('Band Row'),
	equip: 'Resistance band',
	tag: 'Horiz. pull',
	kind: 'reps',
	sets: 3,
	lo: 12,
	hi: 20,
	progress: { of: 'count' },
	rest: BW_REST,
	note: 'Sit tall with the legs long and the band round your feet; pull the handles to your ribs and squeeze. Elbows stay close. No band? Skip it. Easy at 20? Hold the band shorter, or take a heavier one.'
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
			A: { title: 'Gym A: Squat & Row', discipline: 'lift', desc: 'Goblet squat · chest press · seated row · calf raise · plank', warmup: gymWarmup('Goblet Squat') },
			B: { title: 'Gym B: Deadlift & Pulldown', discipline: 'lift', desc: 'Romanian deadlift · shoulder press · lat pulldown · lunge · Copenhagen side plank', warmup: gymWarmup('Romanian Deadlift') }
		},
		routines: {
			A: [
				{ name: 'Goblet Squat', ...why('Goblet Squat'), equip: 'Kettlebell or dumbbell', tag: 'Squat', kind: 'load', sets: 3, lo: 6, hi: 12, progress: { of: 'size', start: 35, inc: 5, rack: 'dumbbell' }, note: 'Hold the weight at your chest and sit down between your knees, chest up. Go as deep as the back stays flat, knees out over the toes. Stand by pushing the floor away.' },
				{ name: 'Chest Press', ...why('Chest Press'), equip: 'Chest press machine (on a multi-press: arm flat)', tag: 'Horiz. push', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 45, inc: 5 }, note: 'Sit back against the pad and press the handles out until the arms are nearly straight; come back slowly to the chest. Set the seat so the handles are level with mid-chest. Keep the shoulder blades on the pad.' },
				{ name: 'Seated Row', ...why('Seated Row'), equip: 'Seated cable row, V-handle', tag: 'Horiz. pull', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 65, inc: 10 }, note: 'Sit tall, pull the handle to your ribs, and squeeze the shoulder blades together. No rocking; let the arms go fully straight between reps.' },
				CALF_RAISE,
				{ name: 'Long-Lever Plank', ...why('Long-Lever Plank'), equip: 'Mat', tag: 'Core', kind: 'hold', sets: 3, lo: 10, hi: 20, progress: { of: 'time', inc: 5 }, note: 'A forearm plank with the elbows a hand’s length in front of the shoulders; squeeze the glutes. It is meant to be hard and short. If the low back sags, stop there. 20 s on all three sets? Put the feet on a bench.' }
			],
			B: [
				{ name: 'Romanian Deadlift', ...why('Romanian Deadlift'), equip: 'Dumbbells', tag: 'Hinge', kind: 'load', sets: 3, lo: 6, hi: 12, progress: { of: 'size', start: 40, inc: 5, rack: 'dumbbell', each: true }, note: 'Knees soft, push the hips straight back and slide the weights down your thighs; then stand tall. The back stays flat. Stop when the hamstrings pull.' },
				{ name: 'Shoulder Press', ...why('Shoulder Press'), equip: 'Shoulder press machine (on a multi-press: arm overhead)', tag: 'Vert. push', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 30, inc: 5 }, note: 'Press straight up from the shoulders without shrugging or arching the back. Set the seat so the handles start at shoulder height, elbows slightly in front of you.' },
				{ name: 'Lat Pulldown', ...why('Lat Pulldown'), equip: 'Pulldown machine', tag: 'Vert. pull', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 65, inc: 10 }, note: 'Chest up, pull the elbows down until the bar reaches your upper chest. Lean back slightly; the bar comes down in front of the face. Let it rise slowly to a full stretch.' },
				{ name: 'DB Reverse Lunge', ...why('DB Reverse Lunge'), equip: 'Dumbbells', tag: 'Lunge', kind: 'load', sets: 3, lo: 8, hi: 12, progress: { of: 'size', start: 20, inc: 5, rack: 'dumbbell', each: true }, side: 'reps', note: 'Take a long step back, drop the back knee nearly to the floor, and push up through the front heel. All the reps on one leg, then the other: weaker leg first, and log its count.' },
				{ name: 'Copenhagen Plank', ...why('Copenhagen Plank'), equip: 'A bench', tag: 'Core / adductors', kind: 'reps', sets: 2, lo: 5, hi: 15, progress: { of: 'count' }, side: 'sets', note: 'Side plank on your forearm, top knee on a bench; lift the bottom leg up to it, then lower. That is one rep. Easy at 15? Rest the top foot on the bench instead of the knee.' }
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
			'1': { title: 'Get Low', discipline: 'lift', desc: 'Deep squat · hinge · push · pull · rear delt · core', warmup: herWarmup('Deep Goblet Squat') },
			'2': { title: 'Bridge Club', discipline: 'lift', desc: 'Lunge · curl · press · row · bridge · calves · core', warmup: herWarmup('DB Reverse Lunge') }
		},
		routines: {
			'1': [
				{ name: 'Deep Goblet Squat', ...why('Deep Goblet Squat'), equip: 'One dumbbell (plate under heels optional)', tag: 'Squat', kind: 'load', sets: 3, lo: 8, hi: 15, progress: { of: 'size', start: 20, inc: 5, rack: 'dumbbell' }, note: 'Hold the weight at your chest and sit deep, until the elbows brush the knees. Stop where the heels rise or the tailbone tucks under; a plate under the heels helps.' },
				{ name: 'Romanian Deadlift', ...why('Romanian Deadlift'), equip: 'Two dumbbells', tag: 'Hinge', kind: 'load', sets: 3, lo: 8, hi: 15, progress: { of: 'size', start: 15, inc: 5, rack: 'dumbbell', each: true }, note: 'Knees soft, push the hips straight back and slide the weights down your thighs; then stand tall. The back stays flat. Stop when the hamstrings pull.' },
				{ name: 'Chest Press', ...why('Chest Press'), equip: 'Chest press machine (on a multi-press: arm flat)', tag: 'Horiz. push', kind: 'load', sets: 3, lo: 6, hi: 15, progress: { of: 'size', start: 20, inc: 5 }, note: 'Sit back against the pad and press the handles out until the arms are nearly straight; come back slowly to the chest. Handles level with mid-chest. Feet flat, on a step if they don’t reach the floor.' },
				{ name: 'Lat Pulldown', ...why('Lat Pulldown'), equip: 'Pulldown machine', tag: 'Vert. pull', kind: 'load', sets: 3, lo: 8, hi: 15, progress: { of: 'size', start: 40, inc: 5 }, note: 'Chest up, pull the elbows down until the bar reaches your upper chest. Set the thigh pad snug so the hips can’t lift; the bar comes down in front of the face. Let it rise slowly to a full stretch.' },
				BAND_FACE_PULL,
				DEAD_BUG
			],
			'2': [
				{ name: 'DB Reverse Lunge', ...why('DB Reverse Lunge'), equip: 'Two dumbbells (none the first session)', tag: 'Lunge', kind: 'load', sets: 3, lo: 8, hi: 15, progress: { of: 'size', start: 10, inc: 5, rack: 'dumbbell', each: true }, side: 'reps', note: 'Take a long step back, drop the back knee nearly to the floor, and push up through the front heel. All the reps on one leg, then the other: weaker leg first, and log its count. First session: no weights.' },
				{ name: 'Leg Curl', ...why('Leg Curl'), equip: 'Seated leg curl (lying is fine)', tag: 'Hamstrings', kind: 'load', sets: 3, lo: 10, hi: 15, progress: { of: 'size', start: 40, inc: 5 }, note: 'Curl the heels down and under you, pause, then let them back slowly. Line your knee up with the machine’s pivot, pad just above the ankle. Hips stay on the seat.' },
				{ name: 'Shoulder Press', ...why('Shoulder Press'), equip: 'Shoulder press machine (on a multi-press: arm overhead)', tag: 'Vert. push', kind: 'load', sets: 3, lo: 6, hi: 15, progress: { of: 'size', start: 15, inc: 5 }, note: 'Press straight up from the shoulders without shrugging or arching the back. If you have to shrug to reach the handles, raise the seat.' },
				{ name: 'Seated Row', ...why('Seated Row'), equip: 'Seated cable row, V-handle', tag: 'Horiz. pull', kind: 'load', sets: 3, lo: 8, hi: 15, progress: { of: 'size', start: 40, inc: 5 }, note: 'Sit tall, pull the handle to your ribs, and squeeze the shoulder blades together. Feet on the plates, no rocking; let the arms go fully straight between reps.' },
				{ name: 'DB Glute Bridge', ...why('DB Glute Bridge'), equip: 'One dumbbell, and a folded mat as a pad', tag: 'Hip ext.', kind: 'load', sets: 3, lo: 10, hi: 15, progress: { of: 'size', start: 25, inc: 5, rack: 'dumbbell' }, note: 'On your back, dumbbell across the hips; drive the hips up, squeeze, pause, lower. Pad the dumbbell with a folded mat and keep the chin tucked. Easy at 35? Put your shoulders up on a bench.' },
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
			studio: { title: 'Yoga class', discipline: 'yoga', desc: 'Vinyasa, or any class at the studio' },
			sculpt: { title: 'Yoga sculpt class', discipline: 'yoga', rare: true, desc: 'A yoga flow with light dumbbells' }
		},
		routines: {
			hips: [
				pose('Low Lunge', 'Hip flexor', 5, 'Back knee down, front knee over the ankle; sink the hips forward and reach the arms up.', true),
				WARRIOR_II,
				CHAIR,
				pose('Half Splits', 'Hamstrings', 5, 'Kneel on the back knee, front leg straight, toes up; fold over it with a flat back.', true),
				pose('Pigeon', 'Hip', 8, 'Front shin across the mat, back leg long behind you; sink the hips and fold forward. Knee complains? Lie on your back and cross the ankle over the other knee.', true),
				pose('Bridge', 'Hip ext.', 5, 'On your back, feet flat and close to you; lift the hips and squeeze the glutes.'),
				pose('Seated Forward Fold', 'Hamstrings', 8, 'Sit with the legs long and fold forward from the hips; bend the knees as much as you need.'),
				SUPINE_TWIST
			],
			spine: [
				WARRIOR_II,
				CHAIR,
				pose('Puppy Pose', 'Thoracic', 6, 'From hands and knees, walk the hands forward and let the chest sink; the hips stay over the knees.'),
				pose('Thread the Needle', 'Thoracic', 5, 'From hands and knees, slide one arm under your chest until that shoulder rests on the mat.', true),
				pose('Sphinx', 'Low back', 6, 'Lie face down, prop yourself on your forearms, and lift the chest; let the low back relax.'),
				pose('Forearm Plank', 'Core', 5, 'On forearms and toes, one straight line from ear to heel; keep breathing.'),
				pose('Cow-Face Arms', 'Shoulders', 5, 'Reach one hand down your back from above and the other up from below; hold a towel between them if they don’t meet.', true),
				pose('Child’s Pose, side reach', 'Lats', 5, 'Sit back on your heels, forehead down, and walk both hands over to one side.', true),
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
			boxing: { title: 'Boxing class', discipline: 'box', desc: 'A class, bag work or pads' }
		},
		routines: { run: [EASY_RUN] }
	}
];

/** Strength's other half: a short workout at home, pooled with the gym — a share of none until a goal gives it one — and the classes that pay strength elsewhere, logged by their length. Never switched: it goes wherever strength goes. */
export const FLOOR: Routines = {
	cycle: { id: 'floor', title: 'Home', routines: ['home'], target: 0, standsInFor: 'lift' },
	routineInfo: {
		// one warm-up line and no cooldown: it is meant to follow a run or lead into yoga, and to stay about ten minutes of work
		home: { title: 'Home: Push-ups, Squats & Rows', discipline: 'bodyweight', desc: 'Three moves, no gym · good after a run or before yoga', warmup: [{ name: 'Bodyweight squats', reps: 10, note: 'Feet a little wider than the hips; sit down between the knees.' }], cooldown: [] },
		strength: { title: 'Strength class', discipline: 'lift', rare: true, desc: 'Any strength or circuit class' },
		climb: { title: 'Climbing', discipline: 'bodyweight', rare: true, desc: 'Bouldering, ropes or an intro class' },
		aerial: { title: 'Aerial class', discipline: 'bodyweight', rare: true, desc: 'Silks, hoop or trapeze' },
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
