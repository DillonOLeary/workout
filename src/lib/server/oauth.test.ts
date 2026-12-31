import { describe, expect, it, vi } from 'vitest';
import { ACCESS_TTL_MS, CODE_TTL_MS, READ, WRITE, bearerGrant, challengeOf, checkAuthorize, exchange, register, seal, unseal, type Code } from './oauth';

vi.mock('$env/dynamic/private', () => ({ env: { LEDGER_PEPPER: 'test-pepper' } }));

const NOW = 1_790_000_000_000;
const VERIFIER = 'a'.repeat(43);
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

function client() {
	const out = register({ client_name: 'Claude', redirect_uris: [CALLBACK] });
	if ('error' in out) throw new Error(out.error);
	return out.client_id;
}
const code = (clientId: string, over: Partial<Code> = {}) =>
	seal('code', { uid: 'u-0123456789', client: clientId, redirect: CALLBACK, challenge: challengeOf(VERIFIER), ...over }, NOW + CODE_TTL_MS);

describe('a signed blob', () => {
	it('comes back as sealed, and only as its own kind', () => {
		const blob = seal('access', { uid: 'u-1' }, NOW + 1000);
		expect(unseal('access', blob, NOW)).toEqual({ uid: 'u-1' });
		expect(unseal('refresh', blob, NOW)).toBeNull();
	});
	it('is refused once expired or tampered with', () => {
		const blob = seal('access', { uid: 'u-1' }, NOW + 1000);
		expect(unseal('access', blob, NOW + 1000)).toBeNull();
		const [body, mac] = blob.split('.');
		const forged = Buffer.from(JSON.stringify({ uid: 'u-2', exp: NOW + 1000 })).toString('base64url');
		expect(unseal('access', `${forged}.${mac}`, NOW)).toBeNull();
		expect(unseal('access', `${body}.x${mac.slice(1)}`, NOW)).toBeNull();
	});
});

describe('registering a client', () => {
	it('takes https and loopback redirects, nothing else', () => {
		expect('client_id' in register({ redirect_uris: [CALLBACK] })).toBe(true);
		expect('client_id' in register({ redirect_uris: ['http://localhost:6274/callback'] })).toBe(true);
		expect(register({ redirect_uris: ['http://evil.example/cb'] })).toEqual({ error: 'invalid_redirect_uri' });
		expect(register({ redirect_uris: [] })).toEqual({ error: 'invalid_redirect_uri' });
		expect(register(null)).toEqual({ error: 'invalid_redirect_uri' });
	});
});

describe('the consent page request', () => {
	const query = (over: Record<string, string> = {}) =>
		new URLSearchParams({ client_id: client(), redirect_uri: CALLBACK, response_type: 'code', code_challenge: challengeOf(VERIFIER), code_challenge_method: 'S256', state: 's1', ...over });
	it('is shown for a registered client at its registered redirect', () => {
		const req = checkAuthorize(query());
		expect('error' in req).toBe(false);
	});
	it('offers writing unless the app asked only to read', () => {
		const mayWrite = (scope?: string) => {
			const req = checkAuthorize(query(scope === undefined ? {} : { scope }));
			return 'error' in req ? null : req.mayWrite;
		};
		expect([undefined, '', `${READ} ${WRITE}`, READ].map(mayWrite)).toEqual([true, true, true, false]);
	});
	it('is refused for another redirect, an unknown client or no PKCE', () => {
		expect('error' in checkAuthorize(query({ redirect_uri: 'https://claude.ai/elsewhere' }))).toBe(true);
		expect('error' in checkAuthorize(query({ client_id: 'nope' }))).toBe(true);
		expect('error' in checkAuthorize(query({ code_challenge_method: 'plain' }))).toBe(true);
	});
});

describe('the token endpoint', () => {
	it('swaps a code and its verifier for tokens that read the same ledger', () => {
		const id = client();
		const out = exchange({ grant_type: 'authorization_code', client_id: id, code: code(id), redirect_uri: CALLBACK, code_verifier: VERIFIER }, NOW);
		if ('error' in out) throw new Error(out.error);
		expect(bearerGrant(`Bearer ${out.access_token}`, NOW)).toEqual({ uid: 'u-0123456789', write: false });
		expect(bearerGrant(`Bearer ${out.access_token}`, NOW + ACCESS_TTL_MS)).toBeNull();
		const again = exchange({ grant_type: 'refresh_token', client_id: id, refresh_token: out.refresh_token }, NOW + ACCESS_TTL_MS);
		if ('error' in again) throw new Error(again.error);
		expect(bearerGrant(`Bearer ${again.access_token}`, NOW + ACCESS_TTL_MS)).toEqual({ uid: 'u-0123456789', write: false });
	});
	it('writes only when the person allowed it, and a refresh neither gains nor loses it', () => {
		const id = client();
		const swap = (over: Partial<Code>) => {
			const out = exchange({ grant_type: 'authorization_code', client_id: id, code: code(id, over), redirect_uri: CALLBACK, code_verifier: VERIFIER }, NOW);
			if ('error' in out) throw new Error(out.error);
			const next = exchange({ grant_type: 'refresh_token', client_id: id, refresh_token: out.refresh_token }, NOW);
			if ('error' in next) throw new Error(next.error);
			return [out, next].map((t) => [t.scope, bearerGrant(`Bearer ${t.access_token}`, NOW)?.write]);
		};
		expect(swap({ write: true })).toEqual([[`${READ} ${WRITE}`, true], [`${READ} ${WRITE}`, true]]);
		expect(swap({})).toEqual([[READ, false], [READ, false]]);
	});
	it('refuses a wrong verifier, another redirect, another client or a stale code', () => {
		const id = client();
		const base = { grant_type: 'authorization_code', client_id: id, code: code(id), redirect_uri: CALLBACK, code_verifier: VERIFIER };
		expect(exchange({ ...base, code_verifier: 'b'.repeat(43) }, NOW)).toEqual({ error: 'invalid_grant' });
		expect(exchange({ ...base, redirect_uri: 'https://claude.ai/x' }, NOW)).toEqual({ error: 'invalid_grant' });
		const other = register({ client_name: 'Other', redirect_uris: [CALLBACK] });
		if ('error' in other) throw new Error(other.error);
		expect(exchange({ ...base, client_id: other.client_id }, NOW)).toEqual({ error: 'invalid_grant' });
		expect(exchange({ ...base, client_id: 'nope' }, NOW)).toEqual({ error: 'invalid_client' });
		expect(exchange(base, NOW + CODE_TTL_MS)).toEqual({ error: 'invalid_grant' });
	});
	it('never takes an access token as a refresh token', () => {
		const id = client();
		const access = seal('access', { uid: 'u-1', client: id }, NOW + ACCESS_TTL_MS);
		expect(exchange({ grant_type: 'refresh_token', client_id: id, refresh_token: access }, NOW)).toEqual({ error: 'invalid_grant' });
	});
});
