import { redirect } from '@sveltejs/kit';
import { readLedgerEvents } from '$lib/server/ledger';
import { currentPlan, goals, planFor, practicesOn, projectSessions, restSeconds } from '$lib/domain/projections';
import { currentState, latestSessionOf } from '$lib/domain/decider';
import { DEFAULT_PROGRAMMES } from '$lib/domain/plans';
import type { LayoutServerLoad } from './$types';

/** one load for every signed-in page: the shipped programmes composed with this person's practices, goals and rest, plus the stream */
export const load: LayoutServerLoad = async ({ locals }) => {
	const uid = locals.uid;
	if (!uid) redirect(303, '/login');

	const events = await readLedgerEvents(uid);
	const state = currentState(events);
	return {
		uid,
		plans: DEFAULT_PROGRAMMES.map((p) => planFor(events, p)),
		rest: restSeconds(events),
		events,
		activePlanId: currentPlan(events).id,
		practicesOn: practicesOn(events),
		goals: goals(events),
		activeSession: state.activeSession
			? (projectSessions(events).find((s) => s.id === state.activeSession) ?? null)
			: null,
		latestSession: latestSessionOf(state)
	};
};
