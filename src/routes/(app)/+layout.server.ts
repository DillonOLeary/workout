import { redirect } from '@sveltejs/kit';
import { readLedgerEvents } from '$lib/server/ledger';
import { homeZone } from '$lib/server/zone';
import { ZONE_COOKIE, zoneOr } from '$lib/zone';
import { currentPlan, goals, planFor, practicesOn, projectSessions, restSeconds } from '$lib/domain/projections';
import { currentState, latestSessionOf } from '$lib/domain/decider';
import { DEFAULT_PROGRAMMES } from '$lib/domain/plans';
import type { LayoutServerLoad } from './$types';

/** one load for every signed-in page: the shipped programmes composed with this person's practices, goals and rest, plus the stream */
export const load: LayoutServerLoad = async ({ locals, cookies }) => {
	const uid = locals.uid;
	if (!uid) redirect(303, '/login');

	const events = await readLedgerEvents(uid);
	const state = currentState(events);
	const plans = DEFAULT_PROGRAMMES.map((p) => planFor(events, p));
	const active = currentPlan(events).id;
	return {
		uid,
		plans,
		/** the one the week runs on, of `plans` */
		plan: plans.find((p) => p.id === active)!,
		/** the phone's zone as its last visit left it, so the first paint has the phone's day */
		tz: zoneOr(cookies.get(ZONE_COOKIE), homeZone()),
		rest: restSeconds(events),
		events,
		practicesOn: practicesOn(events),
		goals: goals(events),
		activeSession: state.activeSession
			? (projectSessions(events).find((s) => s.id === state.activeSession) ?? null)
			: null,
		latestSession: latestSessionOf(state)
	};
};
