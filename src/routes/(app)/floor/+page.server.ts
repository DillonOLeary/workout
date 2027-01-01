import { fail, redirect } from '@sveltejs/kit';
import { tryCommand } from '$lib/server/ledger';
import { requireUid } from '$lib/server/auth';
import { stampedAt } from '$lib/server/stamp';
import { NOTHING_OPEN } from '$lib/domain/commands';
import { parseMeasure } from '$lib/domain/measure';
import type { Actions, PageServerLoad } from './$types';

/** No open session, no gym floor: the guard is a projection, not a flag. */
export const load: PageServerLoad = async ({ parent }) => {
	const { activeSession } = await parent();
	if (!activeSession) redirect(303, '/');
};

async function entryFields(request: Request) {
	const form = await request.formData();
	const measure = parseMeasure(form.get('measure'));
	return {
		measure,
		at: stampedAt(form.get('at')),
		session: String(form.get('session') ?? ''),
		item: String(form.get('item') ?? ''),
		index: Number(form.get('index'))
	};
}

export const actions: Actions = {
	/** one entry, live: a set, a hold, a warm-up step, the run's minutes */
	logEntry: async ({ request, locals }) => {
		const uid = requireUid(locals);
		const { measure, ...id } = await entryFields(request);
		if (!measure) return fail(400, { message: 'Malformed entry.' });
		const err = await tryCommand(uid, { type: 'LogEntry', data: { ...id, measure } });
		if (err) return fail(400, { message: err });
	},

	/** a set you fixed mid-workout: same identity, the measure it should have carried */
	correctEntry: async ({ request, locals }) => {
		const uid = requireUid(locals);
		const { measure, ...id } = await entryFields(request);
		if (!measure) return fail(400, { message: 'Malformed entry.' });
		const err = await tryCommand(uid, { type: 'CorrectEntry', data: { ...id, measure } });
		if (err) return fail(400, { message: err });
	},

	/** close the session; the 303 sends the browser home */
	finish: async ({ locals }) => {
		const err = await tryCommand(requireUid(locals), {
			type: 'FinishSession',
			data: { at: new Date().toISOString() }
		});
		// finished from somewhere else already: that is what was asked for
		if (err && err !== NOTHING_OPEN) return fail(400, { message: err });
		redirect(303, '/');
	}
};
