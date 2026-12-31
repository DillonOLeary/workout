import { dayOf } from '$lib/domain/day';
import { currentState } from '$lib/domain/decider';
import type { LedgerEvent } from '$lib/domain/events';
import { doseLabel, fmtDate, levelLine, loadHint, loadUnit, prepLabel, setsLine, weekChangeLine } from '$lib/domain/labels';
import { cooldownFor, cueFor, levelsOf, restFor, warmupFor, type Exercise, type Plan } from '$lib/domain/plan';
import { DEFAULT_PROGRAMMES } from '$lib/domain/plans';
import { currentPlan, historyFor, projectSessions, sessionSummaryOf, weekChanges, weekStrip } from '$lib/domain/projections';
import { routineExercises, workoutMinutes } from '$lib/domain/steps';
import { queue, weekTally } from '$lib/domain/week';
import { dayArg, menu, plannedSets, practices, sessionOf, setsOf, settingsOf, suggestionFor, titleOf, workoutOf, type ReadTool } from './mcp-tool';

const limitOf = (v: unknown, dflt: number, max: number) => {
	const n = Number(v);
	return Number.isInteger(n) && n > 0 ? Math.min(n, max) : dflt;
};
/** One exercise of a workout: how it is done, and what the rule makes every set next time. */
function exerciseNext(events: LedgerEvent[], plan: Plan, ex: Exercise, now: number) {
	const s = suggestionFor(events, ex, now);
	const hint = loadHint(s, ex);
	return {
		name: ex.name,
		...(s.kind === 'count' && s.variant ? { do_as: s.variant.name } : {}),
		equipment: ex.equip,
		dose: doseLabel(ex),
		...(ex.kind === 'run' ? {} : { next: setsLine(plannedSets(s, ex), ex), ...(ex.kind === 'load' ? { unit: loadUnit(ex) } : {}), rest_seconds: restFor(plan, ex) }),
		...(hint ? { change: hint } : {}),
		...(ex.note ? { how: ex.note } : {}),
		...(ex.why ? { why: ex.why } : {})
	};
}

/** Every tool that only reads. What is left out on purpose: the account id, the passkeys, and the raw stream (`/export` has it). */
export const READ_TOOLS: ReadTool[] = [
	{
		name: 'recent_sessions',
		description: 'Training sessions, newest first: date, routine, discipline, a one-line summary, and every set logged. Give `from` and `to` to reach any part of the history.',
		inputSchema: {
			type: 'object',
			properties: {
				limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many sessions (default 10).' },
				from: { type: 'string', description: 'First day to include, YYYY-MM-DD.' },
				to: { type: 'string', description: 'Last day to include, YYYY-MM-DD.' }
			}
		},
		run: (args, { events, tz }) => {
			const from = dayArg(args.from, 'from') ?? -Infinity;
			const to = dayArg(args.to, 'to') ?? Infinity;
			return projectSessions(events)
				.filter((s) => dayOf(s.at, tz) >= from && dayOf(s.at, tz) <= to)
				.slice(0, limitOf(args.limit, 10, 50))
				.map((s) => sessionOf(s, tz));
		}
	},
	{
		name: 'exercise_history',
		description:
			'Every logged session of one exercise, newest first, with each set (load and reps, or seconds held; `unit` says what a load counts). Call with no exercise to list the exercises that have history.',
		inputSchema: {
			type: 'object',
			properties: {
				exercise: { type: 'string', description: 'The exercise name as the plan calls it, e.g. "Back Squat".' },
				limit: { type: 'integer', minimum: 1, maximum: 100, description: 'How many sessions (default 20).' }
			}
		},
		run: (args, { events, tz }) => {
			const names = [...new Set(projectSessions(events).flatMap((s) => s.rows.map((r) => r.item)))].sort();
			const asked = typeof args.exercise === 'string' ? args.exercise.trim() : '';
			// a name as the model typed it: the plan's casing wins
			const name = names.find((n) => n.toLowerCase() === asked.toLowerCase());
			if (!name) return { exercises: names, ...(asked ? { note: `No history for "${asked}".` } : {}) };
			return { exercise: name, sessions: historyFor(events, name).slice(0, limitOf(args.limit, 20, 100)).map((h) => ({ at: h.at, date: fmtDate(h.at, tz), ...setsOf(name, h.sets) })) };
		}
	},
	{
		name: 'this_week',
		description: 'Where the week stands: sessions done against what the plan asks over the trailing seven days — in all, by practice and day by day — what is behind, any session in progress, and what Today would offer next, best first.',
		inputSchema: { type: 'object', properties: {} },
		run: (_args, { events, now, tz }) => {
			const plan = currentPlan(events);
			const tally = weekTally(events, plan, now, tz);
			const open = projectSessions(events).find((s) => s.id === currentState(events).activeSession);
			return {
				programme: plan.name,
				done: tally.done,
				asked: tally.asked,
				behind: tally.gaps,
				practices: practices(events, plan, now, tz).filter((p) => p.on),
				days: weekStrip(events, now, tz).map((d) => ({ date: d.label, did: d.did })),
				in_progress: open ? { routine: titleOf(open.plan, open.workout.routine), at: open.at, so_far: sessionSummaryOf(open) } : null,
				next: queue(events, plan, now, tz)
					.slice(0, 5)
					.map((c) => ({ routine: c.title, discipline: c.discipline, minutes: c.minutes, due: c.due, why: c.why }))
			};
		}
	},
	{
		name: 'plan_settings',
		description:
			'How the training is set up: the gym programme (and the others on offer), which practices are on, the goal set for each, rest between sets, every routine on the menu, and when any of it was changed.',
		inputSchema: { type: 'object', properties: {} },
		run: (_args, { events, now, tz }) => {
			const plan = currentPlan(events);
			const about = (p: Plan) => ({ name: p.name, schedule: p.schedule, description: p.description });
			return {
				...settingsOf(events, plan, now, tz),
				programme: about(plan),
				other_programmes: DEFAULT_PROGRAMMES.filter((p) => p.id !== plan.id).map(about),
				routines: menu(plan).map((r) => {
					const { title, discipline, desc } = plan.routineInfo[r];
					return { routine: title, discipline, description: desc, minutes: workoutMinutes(plan, workoutOf(events, plan, r)), class: !plan.routines[r] };
				}),
				changes: weekChanges(events).map((c) => ({ date: fmtDate(c.at, tz), at: c.at, change: weekChangeLine(c, (id) => DEFAULT_PROGRAMMES.find((p) => p.id === id)?.name ?? id) }))
			};
		}
	},
	{
		name: 'workout_details',
		description:
			'One workout written out: warm-up, each exercise with how to do it and the exact sets and loads the progression rule gives next, and cooldown. Call with no routine for the one Today offers first.',
		inputSchema: { type: 'object', properties: { routine: { type: 'string', description: 'The routine’s title as plan_settings lists it, e.g. "Gym A: Squat & Row".' } } },
		run: (args, { events, now, tz }) => {
			const plan = currentPlan(events);
			const asked = typeof args.routine === 'string' ? args.routine.trim().toLowerCase() : '';
			const key = asked ? menu(plan).find((r) => plan.routineInfo[r].title.toLowerCase() === asked) : queue(events, plan, now, tz)[0]?.workout.routine;
			if (!key) return { routines: menu(plan).map((r) => plan.routineInfo[r].title), note: asked ? `No routine called "${args.routine}".` : 'Every practice is off, so nothing is offered.' };
			const info = plan.routineInfo[key];
			const workout = workoutOf(events, plan, key);
			const about = { routine: info.title, discipline: info.discipline, description: info.desc, minutes: workoutMinutes(plan, workout) };
			if (!plan.routines[key]) return { ...about, class: true };
			const levels = levelsOf(plan, key);
			const cue = cueFor(plan, key);
			return {
				...about,
				...(levels && workout.rounds ? { level: levelLine(levels, workout.rounds) } : {}),
				...(cue ? { cue } : {}),
				warm_up: warmupFor(plan, key).map(prepLabel),
				exercises: routineExercises(plan, workout).map((ex) => exerciseNext(events, plan, ex, now)),
				cooldown: cooldownFor(plan, key).map(prepLabel)
			};
		}
	},
	{
		name: 'monthly_totals',
		description: 'The whole history by month, newest first: how many sessions, and how many of each discipline.',
		inputSchema: { type: 'object', properties: {} },
		run: (_args, { events, tz }) => {
			const months = new Map<string, { month: string; sessions: number; by_discipline: Record<string, number> }>();
			for (const s of projectSessions(events)) {
				const month = new Date(dayOf(s.at, tz)).toISOString().slice(0, 7);
				let m = months.get(month);
				if (!m) months.set(month, (m = { month, sessions: 0, by_discipline: {} }));
				m.sessions++;
				m.by_discipline[s.discipline] = (m.by_discipline[s.discipline] ?? 0) + 1;
			}
			return { sessions: projectSessions(events).length, months: [...months.values()] };
		}
	}
];
