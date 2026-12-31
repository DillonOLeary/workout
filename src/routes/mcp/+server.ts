import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { READ, WRITE, bearerGrant } from '$lib/server/oauth';
import { handleRpc, type RpcRequest } from '$lib/server/mcp';
import { readLedgerEvents, tryCommand } from '$lib/server/ledger';
import type { RequestHandler } from './$types';

/** The zone the ledger's days are in when no browser is there to say: a Worker's own clock is UTC. */
const homeZone = () => env.HOME_TZ || 'America/New_York';

/** No token, or a dead one: the 401 that tells an MCP client where to sign in. */
const unauthorized = (origin: string) =>
	new Response(JSON.stringify({ error: 'invalid_token' }), {
		status: 401,
		headers: { 'content-type': 'application/json', 'www-authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", scope="${READ} ${WRITE}"` }
	});

/** The MCP endpoint: one JSON-RPC message per POST, answered in JSON; the stream is read only when a tool asks, one connection per unit of work. */
export const POST: RequestHandler = async ({ request, url }) => {
	const grant = bearerGrant(request.headers.get('authorization'));
	if (!grant) return unauthorized(url.origin);
	const msg = (await request.json().catch(() => null)) as RpcRequest | null;
	if (!msg || Array.isArray(msg)) return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'One JSON-RPC message per request' } }, { status: 400 });
	const { uid, write } = grant;
	const answer = await handleRpc(msg, { events: () => readLedgerEvents(uid), execute: (commands) => tryCommand(uid, commands), write, now: Date.now(), tz: homeZone() });
	return answer ? json(answer) : new Response(null, { status: 202 });
};

/** No server-sent stream and no session to end: this server only answers. */
export const GET: RequestHandler = () => new Response(null, { status: 405, headers: { allow: 'POST' } });
export const DELETE: RequestHandler = () => new Response(null, { status: 405, headers: { allow: 'POST' } });
