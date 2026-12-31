import { json } from '@sveltejs/kit';
import { exchange } from '$lib/server/oauth';
import type { RequestHandler } from './$types';

/** The token endpoint: a code (with its PKCE verifier) or a refresh token in, a fresh pair out. Form-encoded and Origin-less by the spec, so hooks.server.ts exempts it from the CSRF check. */
export const POST: RequestHandler = async ({ request }) => {
	const form = Object.fromEntries([...(await request.formData())].map(([k, v]) => [k, typeof v === 'string' ? v : undefined]));
	const out = exchange(form);
	const headers = { 'cache-control': 'no-store' };
	return 'error' in out ? json(out, { status: out.error === 'invalid_client' ? 401 : 400, headers }) : json(out, { headers });
};
