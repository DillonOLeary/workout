import { json } from '@sveltejs/kit';
import { register } from '$lib/server/oauth';
import type { RequestHandler } from './$types';

/** Dynamic client registration: Duet registers itself here the first time it connects; nothing is stored. */
export const POST: RequestHandler = async ({ request }) => {
	const out = register(await request.json().catch(() => null));
	if ('error' in out) return json({ error: out.error }, { status: 400 });
	return json(
		{ client_id: out.client_id, client_name: out.client.name, redirect_uris: out.client.redirects, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' },
		{ status: 201 }
	);
};
