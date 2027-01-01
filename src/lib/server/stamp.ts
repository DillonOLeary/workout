import type { Workout } from '$lib/domain/events';
import { disciplineOf, levelsOf, type Discipline } from '$lib/domain/plan';
import { SHIPPED_PLANS } from '$lib/domain/plans';

/**
 * When an entry happened: the phone's tap time, if it is a time within the last twelve hours and not ahead by more than a
 * clock's drift — so a set that waited out a dead link keeps the moment it was done; otherwise now. Stamped at the edge, like every timestamp.
 */
export function stampedAt(raw: FormDataEntryValue | null, now = Date.now()): string {
	const t = typeof raw === 'string' ? Date.parse(raw) : NaN;
	return new Date(Number.isFinite(t) && t <= now + 2 * 60_000 && t >= now - 12 * 3_600_000 ? t : now).toISOString();
}

/** What a routine IS, from the whole programme — so the discipline is stamped at the edge whatever this person switched */
export function stampDiscipline(planId: string, routine: string): Discipline | undefined {
	const plan = SHIPPED_PLANS.find((p) => p.id === planId);
	// a page left open since before a routine was retired still offers it: there is nothing to walk
	return plan?.routineInfo[routine]?.retired ? undefined : disciplineOf(plan, routine);
}
/** A circuit's rounds, one of its levels — Level I when none was posted; straight sets take none */
export function stampRounds(plan: string, w: Workout): Workout | null {
	const levels = levelsOf(SHIPPED_PLANS.find((p) => p.id === plan), w.routine);
	if (!levels) return w.rounds === undefined ? w : null;
	if (w.rounds === undefined) return { ...w, rounds: levels[0] };
	return levels.includes(w.rounds) ? w : null;
}

/** What a session says it was: the programme, the discipline, the routine and a circuit's rounds. */
export type Stamped = { plan: string; discipline: Discipline } & Workout;
/** A routine asked for, stamped as the session will carry it — or the sentence that says why it can't be. Every way in goes through here. */
export function stampWorkout(plan: string, asked: Workout): Stamped | string {
	const discipline = stampDiscipline(plan, asked.routine);
	if (!discipline) return 'That routine is not on this plan.';
	const workout = stampRounds(plan, asked);
	return workout ? { plan, discipline, ...workout } : 'That level is not on this routine.';
}

const DAY = 86_400_000;
/** A backdated time as stored: ISO, within the fortnight a past session can be logged in and not ahead of now by more than a clock's drift; null otherwise. */
export function backdated(raw: FormDataEntryValue | null, now = Date.now()): string | null {
	const t = typeof raw === 'string' ? Date.parse(raw) : NaN;
	return Number.isFinite(t) && t <= now + 2 * 60_000 && t >= now - 14 * DAY ? new Date(t).toISOString() : null;
}
