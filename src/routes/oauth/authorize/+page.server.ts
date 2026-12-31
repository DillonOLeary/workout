import { error, redirect } from '@sveltejs/kit';
import { CODE_TTL_MS, checkAuthorize, seal } from '$lib/server/oauth';
import type { Actions, PageServerLoad } from './$types';

/** The consent page an MCP client sends you to: signed out, it is the login page first and back here after. */
export const load: PageServerLoad = async ({ url, locals }) => {
	const req = checkAuthorize(url.searchParams);
	if ('error' in req) error(400, req.error);
	if (!locals.uid) redirect(303, `/login?next=${encodeURIComponent(url.pathname + url.search)}`);
	return { name: req.client.name, host: new URL(req.redirect).host, mayWrite: req.mayWrite };
};

export const actions: Actions = {
	/** Read and change, read only, or neither: every way back to the client, with a code it has five minutes to spend, or with access_denied. */
	default: async ({ url, request, locals }) => {
		const req = checkAuthorize(url.searchParams);
		if ('error' in req) error(400, req.error);
		const uid = locals.uid;
		if (!uid) redirect(303, `/login?next=${encodeURIComponent(url.pathname + url.search)}`);
		const back = new URL(req.redirect);
		const decision = (await request.formData()).get('decision');
		if (decision === 'read' || (decision === 'write' && req.mayWrite)) {
			const code = seal('code', { uid, client: req.clientId, redirect: req.redirect, challenge: req.challenge, ...(decision === 'write' ? { write: true } : {}) }, Date.now() + CODE_TTL_MS);
			back.searchParams.set('code', code);
		} else back.searchParams.set('error', 'access_denied');
		if (req.state !== null) back.searchParams.set('state', req.state);
		back.searchParams.set('iss', url.origin);
		redirect(303, back.toString());
	}
};
