import { createHash } from 'node:crypto';
import type { AfterEntry, LedgerCommand } from '$lib/domain/commands';
import { instantOf } from '$lib/domain/day';
import { currentState, latestSessionOf } from '$lib/domain/decider';
import type { LedgerEvent } from '$lib/domain/events';
import { practiceLabel, setsLine } from '$lib/domain/labels';
import { countOf, loadOf, measureFor, milesOf, normaliseMeasure, runMeasure, type Measure } from '$lib/domain/measure';
import { PRACTICES, cooldownFor, isStretchLine, planExercises, warmupFor, type Exercise, type Goal, type Plan } from '$lib/domain/plan';
import { BLOCKS, DEFAULT_PROGRAMMES } from '$lib/domain/plans';
import { currentPlan, goals, planFor, projectSessions, sessionEntries } from '$lib/domain/projections';
import { routineExercises } from '$lib/domain/steps';
import { Refusal, dayArg, menu, plannedSets, sessionOf, settingsOf, suggestionFor, workoutOf, type WriteTool } from './mcp-tool';
import { backdated, stampDiscipline, stampRounds } from './stamp';

// Every writing tool is a command through the decider, stamped here as a form action stamps one. A client may send a call twice, so each is
// safe to repeat: a set carries its number, and a past workout's id is made from what it was and when.

const SETS = {
	type: 'array',
	minItems: 1,
	description: 'The sets, each with its number. Give what the exercise counts: weight (lb) and reps, reps alone, seconds held, or minutes (and miles, for a run whose distance is known).',
	items: {
		type: 'object',
		properties: {
			set: { type: 'integer', minimum: 1, maximum: 20, description: 'Which set it was, from 1. For a move done on one side at a time (dose "L/R"), 1 is left, 2 is right.' },
			weight: { type: 'number', description: 'Pounds; for dumbbells, per hand.' },
			reps: { type: 'integer' },
			seconds: { type: 'integer' },
			minutes: { type: 'number' },
			miles: { type: 'number', description: 'A run’s distance, only when the person said it.' }
		},
		required: ['set']
	}
};
const EXERCISE = { type: 'string', description: 'The exercise’s name as workout_details gives it, e.g. "Goblet Squat".' };
const ROUTINE = { type: 'string', description: 'The routine’s title as plan_settings lists it.' };

type SetArg = { set: number; weight?: number; reps?: number; seconds?: number; minutes?: number; miles?: number };
const FIELDS = ['weight', 'reps', 'seconds', 'minutes', 'miles'] as const;
const same = (a: string, b: unknown) => typeof b === 'string' && a.toLowerCase() === b.trim().toLowerCase();

function setArgs(raw: unknown): SetArg[] {
	if (!Array.isArray(raw) || !raw.length) throw new Refusal('Give at least one set.');
	const out = raw.map((r: Record<string, unknown> | null): SetArg => {
		const n = r?.set;
		if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 20) throw new Refusal('Every set needs its number, from 1 to 20.');
		const set: SetArg = { set: n };
		for (const f of FIELDS) {
			const v = r?.[f];
			if (v === undefined || v === null) continue;
			if (typeof v !== 'number' || !Number.isFinite(v)) throw new Refusal(`"${f}" must be a number.`);
			set[f] = v;
		}
		return set;
	});
	if (new Set(out.map((s) => s.set)).size !== out.length) throw new Refusal('The same set number is there twice.');
	return out;
}

/** What each kind of exercise is counted in: exactly these fields, and those it `may` have, so nothing the person said is dropped on the way in. */
const COUNTS: Record<Exercise['kind'], { fields: (typeof FIELDS)[number][]; may?: (typeof FIELDS)[number]; says: string }> = {
	load: { fields: ['weight', 'reps'], says: 'weight and reps' },
	reps: { fields: ['reps'], says: 'reps alone' },
	hold: { fields: ['seconds'], says: 'seconds' },
	run: { fields: ['minutes'], may: 'miles', says: 'minutes, and miles if known' }
};
/** A set as its exercise measures it; a hold keeps the seconds it was meant to reach, which is how the rule knows the bell rang. */
function measureOf(ex: Exercise, s: SetArg, planned: Measure[]): Measure {
	const { fields, may, says } = COUNTS[ex.kind];
	if (FIELDS.some((f) => f !== may && (s[f] !== undefined) !== fields.includes(f))) throw new Refusal(`${ex.name} is counted in ${says}.`);
	if (ex.kind === 'run') return normaliseMeasure(runMeasure(s.minutes!, s.miles));
	const aim = planned[Math.min(s.set, planned.length) - 1];
	return measureFor(ex, { load: s.weight ?? 0, count: (s.reps ?? s.seconds)!, ...(aim ? { target: countOf(aim) } : {}) });
}

/** Everything that can be logged in a routine: its own exercises, its stretches, then any other the plan has. */
const loggable = (plan: Plan, routine: string): Exercise[] => [
	...routineExercises(plan, { routine }),
	...[...warmupFor(plan, routine), ...cooldownFor(plan, routine)].filter(isStretchLine),
	...planExercises(plan)
];
function exerciseArg(plan: Plan, routine: string, name: unknown): Exercise {
	const all = loggable(plan, routine);
	const ex = all.find((e) => same(e.name, name));
	if (!ex) throw new Refusal(`The plan has no exercise called "${String(name)}". This workout’s are: ${routineExercises(plan, { routine }).map((e) => e.name).join(', ')}.`);
	return ex;
}
function routineArg(plan: Plan, title: unknown): string {
	const key = menu(plan).find((r) => same(plan.routineInfo[r].title, title));
	if (!key) throw new Refusal(`No routine called "${String(title)}". There are: ${menu(plan).map((r) => plan.routineInfo[r].title).join(', ')}.`);
	return key;
}
/** What the session says it was, stamped as the form actions stamp it. */
function stamped(events: LedgerEvent[], plan: Plan, routine: string) {
	const discipline = stampDiscipline(plan.id, routine);
	const workout = stampRounds(plan.id, workoutOf(events, plan, routine));
	if (!discipline || !workout) throw new Refusal('That routine is not on this plan.');
	return { plan: plan.id, discipline, ...workout };
}
const viewOf = (events: LedgerEvent[], session: string, tz: string) => {
	const s = projectSessions(events).find((x) => x.id === session);
	return s ? sessionOf(s, tz) : null;
};
const iso = (t: number) => new Date(t).toISOString();

/** Every tool that writes. */
export const WRITE_TOOLS: WriteTool[] = [
	{
		name: 'start_workout',
		description: 'Start a live workout now. Only one can be in progress. For something already done, use log_past_workout.',
		inputSchema: { type: 'object', properties: { routine: ROUTINE }, required: ['routine'] },
		run: async (args, { events, now, tz, execute }) => {
			const plan = currentPlan(events);
			const routine = routineArg(plan, args.routine);
			if (!plan.routines[routine]) throw new Refusal('A class is logged once it is done, by its length: use log_past_workout.');
			const session = crypto.randomUUID();
			return { started: viewOf(await execute([{ type: 'StartSession', data: { session, at: iso(now), ...stamped(events, plan, routine) } }]), session, tz) };
		}
	},
	{
		name: 'log_sets',
		description: 'Log sets of one exercise into the workout in progress. A set that is already there with the same numbers is left alone, so repeating a call is safe.',
		inputSchema: { type: 'object', properties: { exercise: EXERCISE, sets: SETS }, required: ['exercise', 'sets'] },
		run: async (args, { events, now, tz, execute }) => {
			const session = currentState(events).activeSession;
			const open = session && projectSessions(events).find((s) => s.id === session);
			if (!session || !open) throw new Refusal('No workout in progress: start one with start_workout, or log a finished one with log_past_workout.');
			const plan = planFor(events, DEFAULT_PROGRAMMES.find((p) => p.id === open.plan) ?? currentPlan(events));
			const ex = exerciseArg(plan, open.workout.routine, args.exercise);
			const planned = plannedSets(suggestionFor(events, ex, now), ex);
			const there = sessionEntries(events, session).filter((e) => e.item === ex.name);
			const commands: LedgerCommand[] = [];
			for (const s of setArgs(args.sets)) {
				const measure = measureOf(ex, s, planned);
				const was = there.find((e) => e.index === s.set)?.measure;
				if (was && (loadOf(was) !== loadOf(measure) || countOf(was) !== countOf(measure) || milesOf(was) !== milesOf(measure)))
					throw new Refusal(`Set ${s.set} of ${ex.name} is already logged as ${setsLine([was], ex)}. Use correct_sets to change it.`);
				if (!was) commands.push({ type: 'LogEntry', data: { session, item: ex.name, index: s.set, at: iso(now), measure } });
			}
			return { logged: commands.length, workout: viewOf(commands.length ? await execute(commands) : events, session, tz) };
		}
	},
	{
		name: 'finish_workout',
		description: 'Finish the workout in progress. It counts toward the week from here.',
		inputSchema: { type: 'object', properties: {} },
		run: async (_args, { events, now, tz, execute }) => {
			const session = currentState(events).activeSession;
			const after = await execute([{ type: 'FinishSession', data: { at: iso(now) } }]);
			return { finished: session && viewOf(after, session, tz) };
		}
	},
	{
		name: 'log_past_workout',
		description:
			'Log a whole workout that is already over, from the last 14 days. A run or a class needs only its minutes; a run can say its miles too. Anything else needs `exercises`, or `as_planned: true` when the person says they did it exactly as the plan had it.',
		inputSchema: {
			type: 'object',
			properties: {
				routine: ROUTINE,
				day: { type: 'string', description: 'The day it was, YYYY-MM-DD.' },
				time: { type: 'string', description: 'When it began, 24-hour HH:MM, on the person’s own clock.' },
				minutes: { type: 'integer', minimum: 1, maximum: 600, description: 'How long it took.' },
				miles: { type: 'number', description: 'How far a run went, only when the person said it.' },
				exercises: { type: 'array', items: { type: 'object', properties: { exercise: EXERCISE, sets: SETS }, required: ['exercise', 'sets'] } },
				as_planned: { type: 'boolean' }
			},
			required: ['routine', 'day', 'time', 'minutes']
		},
		run: async (args, { events, now, tz, execute }) => {
			const plan = currentPlan(events);
			const routine = routineArg(plan, args.routine);
			const day = dayArg(args.day, 'day');
			const clock = typeof args.time === 'string' ? /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(args.time) : null;
			const minutes = args.minutes;
			const miles = args.miles ?? undefined;
			if (day === null || !clock) throw new Refusal('When did it begin? Give the day as 2026-12-31 and the time as 18:30.');
			if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1 || minutes > 600) throw new Refusal('How long did it take? Give whole minutes, 1 to 600.');
			if (miles !== undefined && typeof miles !== 'number') throw new Refusal('"miles" must be a number.');
			const began = instantOf(day, Number(clock[1]) * 60 + Number(clock[2]), tz);
			const startAt = backdated(iso(began), now);
			const at = backdated(iso(began + minutes * 60_000), now);
			if (!startAt || !at) throw new Refusal('A past workout has to be over already, and from the last 14 days.');

			const own = routineExercises(plan, { routine });
			const run = own.find((e) => e.kind === 'run');
			const byLength = !plan.routines[routine] ? plan.routineInfo[routine].title : run?.name;
			const entries: AfterEntry[] = [];
			const add = (ex: Exercise, sets: Measure[], numbers?: number[]) => sets.forEach((measure, k) => entries.push({ item: ex.name, index: numbers?.[k] ?? k + 1, measure }));
			if (byLength) {
				if (Array.isArray(args.exercises) && args.exercises.length) throw new Refusal(`${plan.routineInfo[routine].title} is logged by its length, not by exercises.`);
				entries.push({ item: byLength, index: 1, measure: runMeasure(minutes, miles) });
			} else if (miles !== undefined) {
				// no entry of a lift could carry it, so it is refused rather than dropped
				throw new Refusal('Only a run has a distance.');
			} else if (Array.isArray(args.exercises) && args.exercises.length) {
				for (const x of args.exercises as { exercise?: unknown; sets?: unknown }[]) {
					const ex = exerciseArg(plan, routine, x?.exercise);
					if (ex.kind === 'run') throw new Refusal('Log the run as its own workout.');
					const planned = plannedSets(suggestionFor(events, ex, now), ex);
					const sets = setArgs(x?.sets);
					add(ex, sets.map((s) => measureOf(ex, s, planned)), sets.map((s) => s.set));
				}
			} else if (args.as_planned === true) {
				for (const ex of own) add(ex, plannedSets(suggestionFor(events, ex, now), ex));
			} else throw new Refusal('What was done? Give the exercises with their sets, or as_planned if it went exactly as the plan had it.');

			// the same routine at the same time is the same workout however often it is sent — until it is removed, when it can be logged again
			const removed = events.filter((e) => e.type === 'SessionRemoved').length;
			const h = createHash('sha256').update(`${routine}|${startAt}|${removed}`).digest('hex');
			const session = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
			return { logged: viewOf(await execute([{ type: 'LogAfter', data: { session, startAt, at, entries, ...stamped(events, plan, routine) } }]), session, tz) };
		}
	},
	{
		name: 'correct_sets',
		description: 'Fix sets that were logged wrong, in the workout in progress or else the latest one; older ones cannot be changed. Give only the numbers that change.',
		inputSchema: { type: 'object', properties: { exercise: EXERCISE, sets: SETS }, required: ['exercise', 'sets'] },
		run: async (args, { events, now, tz, execute }) => {
			const state = currentState(events);
			const session = state.activeSession ?? latestSessionOf(state);
			if (!session) throw new Refusal('There is no workout to correct.');
			const entries = sessionEntries(events, session).filter((e) => same(e.item, args.exercise));
			if (!entries.length) throw new Refusal(`The latest workout has no "${String(args.exercise)}".`);
			const commands = setArgs(args.sets).map((s): LedgerCommand => {
				const was = entries.find((e) => e.index === s.set);
				if (!was) throw new Refusal(`Set ${s.set} of ${entries[0].item} was never logged.`);
				return { type: 'CorrectEntry', data: { session, item: was.item, index: s.set, at: iso(now), measure: corrected(was.item, was.measure, s) } };
			});
			return { corrected: viewOf(await execute(commands), session, tz) };
		}
	},
	{
		name: 'remove_workout',
		description: 'Take a whole workout out of the ledger, so it no longer counts. Confirm with the person first, naming its date and routine.',
		destructive: true,
		inputSchema: { type: 'object', properties: { session: { type: 'string', description: 'The workout’s `session` id, from recent_sessions.' } }, required: ['session'] },
		run: async (args, { events, now, tz, execute }) => {
			const session = String(args.session ?? '');
			const was = viewOf(events, session, tz);
			await execute([{ type: 'RemoveSession', data: { session, at: iso(now) } }]);
			return was ? { removed: was } : { note: 'That workout was already removed.' };
		}
	},
	{
		name: 'change_settings',
		description:
			'Change how the training is set up: the gym programme, the rest between sets, and for each practice whether it is on and its goal. Give only what changes; all of it lands together or none does. The exercises inside a routine cannot be changed here.',
		inputSchema: {
			type: 'object',
			properties: {
				programme: { type: 'string', enum: DEFAULT_PROGRAMMES.map((p) => p.name) },
				rest_seconds: { type: 'integer', minimum: 30, maximum: 180, multipleOf: 15 },
				practices: {
					type: 'array',
					items: {
						type: 'object',
						properties: {
							practice: { type: 'string', enum: PRACTICES.map(practiceLabel) },
							on: { type: 'boolean' },
							sessions_a_week: { type: 'integer', minimum: 1, maximum: 7 },
							minutes_a_run: { type: 'integer', minimum: 10, maximum: 90, description: 'Cardio only.' },
							at_home: { type: 'integer', minimum: 0, maximum: 7, description: 'Strength only: how many of its sessions are at home instead of the gym.' }
						},
						required: ['practice']
					}
				}
			}
		},
		run: async (args, { events, now, tz, execute }) => {
			const at = iso(now);
			const commands: LedgerCommand[] = [];
			let programme = DEFAULT_PROGRAMMES.find((p) => p.id === currentPlan(events).id)!;
			if (args.programme !== undefined) {
				const asked = DEFAULT_PROGRAMMES.find((p) => same(p.name, args.programme));
				if (!asked) throw new Refusal(`The programmes are: ${DEFAULT_PROGRAMMES.map((p) => p.name).join(', ')}.`);
				programme = asked;
				commands.push({ type: 'SelectProgramme', data: { programme: programme.id, at } });
			}
			if (args.rest_seconds !== undefined) commands.push({ type: 'SetRest', data: { seconds: args.rest_seconds as number, at } });
			if (args.practices !== undefined && !Array.isArray(args.practices)) throw new Refusal('"practices" is a list.');
			for (const p of (args.practices ?? []) as Record<string, unknown>[]) {
				const practice = PRACTICES.find((id) => same(practiceLabel(id), p?.practice));
				if (!practice) throw new Refusal(`The practices are: ${PRACTICES.map(practiceLabel).join(', ')}.`);
				if (p.on !== undefined) {
					if (typeof p.on !== 'boolean') throw new Refusal('"on" is true or false.');
					commands.push({ type: 'TogglePractice', data: { practice, on: p.on, at } });
				}
				if (p.sessions_a_week === undefined && p.minutes_a_run === undefined && p.at_home === undefined) continue;
				// a GoalSet replaces the one before it, so what was not mentioned is carried over
				const was: Partial<Goal> = goals(events)[practice] ?? {};
				const usual = [...programme.cycles, ...BLOCKS.map((b) => b.cycle)].find((c) => c.id === practice)!.target;
				const sessions = (p.sessions_a_week ?? was.sessions ?? usual) as number;
				const minutes = (p.minutes_a_run ?? was.minutes) as number | undefined;
				const floor = p.at_home !== undefined ? (p.at_home as number) : was.floor && Math.min(was.floor, sessions);
				commands.push({ type: 'SetGoal', data: { practice, sessions, at, ...(minutes !== undefined ? { minutes } : {}), ...(floor !== undefined ? { floor } : {}) } });
			}
			if (!commands.length) throw new Refusal('Nothing to change.');
			const after = await execute(commands);
			return { settings: settingsOf(after, currentPlan(after), now, tz) };
		}
	}
];

/** A logged measure with what was wrong put right: it still counts what it counted, and keeps what was not mentioned. */
function corrected(name: string, was: Measure, s: SetArg): Measure {
	const only = (...fields: (typeof FIELDS)[number][]) => {
		if (!fields.some((f) => s[f] !== undefined) || FIELDS.some((f) => s[f] !== undefined && !fields.includes(f))) throw new Refusal(`${name} is counted in ${fields.join(' and ')}.`);
	};
	switch (was.of) {
		case 'load':
			only('weight', 'reps');
			return { of: 'load', load: s.weight ?? was.load, reps: s.reps ?? was.reps };
		case 'reps':
			only('reps');
			return { of: 'reps', reps: s.reps! };
		case 'hold':
			only('seconds');
			return { ...was, seconds: s.seconds! };
		case 'duration':
			only('minutes', 'miles');
			return runMeasure(s.minutes ?? was.minutes, s.miles ?? was.miles);
		case 'step':
			throw new Refusal(`${name} has nothing to correct.`);
	}
}
