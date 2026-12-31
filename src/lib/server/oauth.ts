import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '$env/dynamic/private';

// The OAuth server Duet (or any MCP client) signs in through. Like the passkey ceremony, it keeps no state: every client id, code and token
// is a signed blob, so a deploy needs no table. The cost is revocation — a token lives until it expires; rotating LEDGER_PEPPER ends them all.

/** Lifetimes: a code is spent within seconds, an access token is refreshed hourly, a refresh token outlives a long holiday. */
export const CODE_TTL_MS = 5 * 60_000;
export const ACCESS_TTL_MS = 60 * 60_000;
export const REFRESH_TTL_MS = 90 * 86_400_000;

/** What a connection may do. Reading is every connection's; writing is given on the consent page, never assumed. */
export const READ = 'ledger:read';
export const WRITE = 'ledger:write';
const SCOPES = [READ, WRITE];
const scopeOf = (write: boolean | undefined) => (write ? SCOPES.join(' ') : READ);

type Kind = 'client' | 'code' | 'access' | 'refresh';
/** A registered client: its name and the redirect URIs it may receive a code at. */
export type Client = { name: string; redirects: string[] };
/** What a code carries to the token endpoint: whose ledger, for which client and redirect, the PKCE challenge it was asked with, and whether it may write. */
export type Code = { uid: string; client: string; redirect: string; challenge: string; write?: boolean };
/** What a token carries: whose ledger, for which client, and whether it may write — a token from before there was writing says nothing, and reads. */
export type Grant = { uid: string; client: string; write?: boolean };

function pepper(): string {
	const p = env.LEDGER_PEPPER;
	if (!p) throw new Error('Missing LEDGER_PEPPER env var');
	return p;
}
const mac = (kind: Kind, body: string) => createHmac('sha256', pepper()).update(`oauth:${kind}:${body}`).digest('base64url');

/** Signs a payload as one kind of blob; exp is optional (a client id does not expire). */
export function seal<T extends object>(kind: Kind, payload: T, exp?: number): string {
	const body = Buffer.from(JSON.stringify(exp === undefined ? payload : { ...payload, exp })).toString('base64url');
	return `${body}.${mac(kind, body)}`;
}

/** The payload, if the blob is this kind, untampered and in time; else null. */
export function unseal<T>(kind: Kind, blob: unknown, now = Date.now()): T | null {
	if (typeof blob !== 'string') return null;
	const dot = blob.lastIndexOf('.');
	if (dot < 1) return null;
	const body = blob.slice(0, dot);
	const given = Buffer.from(blob.slice(dot + 1));
	const expected = Buffer.from(mac(kind, body));
	if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
	try {
		const p = JSON.parse(Buffer.from(body, 'base64url').toString()) as T & { exp?: number };
		if (p.exp !== undefined && !(p.exp > now)) return null;
		const { exp: _, ...rest } = p;
		return rest as T;
	} catch {
		return null;
	}
}

/** A redirect URI a client may register: https anywhere, or http on loopback for a client on this machine. */
export function allowedRedirect(uri: unknown): uri is string {
	if (typeof uri !== 'string') return false;
	try {
		const u = new URL(uri);
		if (u.hash) return false;
		if (u.protocol === 'https:') return true;
		return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
	} catch {
		return false;
	}
}

/** Dynamic client registration (RFC 7591): the client id is the signed registration itself. */
export function register(body: unknown): { client_id: string; client: Client } | { error: string } {
	const b = (body ?? {}) as { redirect_uris?: unknown; client_name?: unknown };
	const redirects = Array.isArray(b.redirect_uris) ? b.redirect_uris : [];
	if (!redirects.length || redirects.length > 5 || !redirects.every(allowedRedirect)) return { error: 'invalid_redirect_uri' };
	const name = typeof b.client_name === 'string' && b.client_name.trim() ? b.client_name.trim().slice(0, 80) : 'An MCP client';
	const client: Client = { name, redirects: redirects as string[] };
	return { client_id: seal('client', client), client };
}

/** The PKCE S256 transform: what a verifier's challenge must be. */
export const challengeOf = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

/** A verifier as RFC 7636 allows it: 43 to 128 unreserved characters. */
const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;

/** What the token endpoint answers with on success. */
export type TokenSet = { access_token: string; token_type: 'Bearer'; expires_in: number; refresh_token: string; scope: string };

function issue(g: Grant, now: number): TokenSet {
	const grant: Grant = { uid: g.uid, client: g.client, ...(g.write === true ? { write: true } : {}) };
	return {
		access_token: seal('access', grant, now + ACCESS_TTL_MS),
		token_type: 'Bearer',
		expires_in: ACCESS_TTL_MS / 1000,
		refresh_token: seal('refresh', grant, now + REFRESH_TTL_MS),
		scope: scopeOf(grant.write)
	};
}

/** The token endpoint's rule for both grants; an OAuth error code otherwise. */
export function exchange(form: Record<string, string | undefined>, now = Date.now()): TokenSet | { error: string } {
	const clientId = form.client_id;
	if (!unseal<Client>('client', clientId)) return { error: 'invalid_client' };
	if (form.grant_type === 'authorization_code') {
		const code = unseal<Code>('code', form.code, now);
		if (!code || code.client !== clientId || code.redirect !== form.redirect_uri) return { error: 'invalid_grant' };
		const verifier = form.code_verifier ?? '';
		if (!VERIFIER.test(verifier) || challengeOf(verifier) !== code.challenge) return { error: 'invalid_grant' };
		return issue({ uid: code.uid, client: code.client, write: code.write }, now);
	}
	if (form.grant_type === 'refresh_token') {
		const grant = unseal<Grant>('refresh', form.refresh_token, now);
		if (!grant || grant.client !== clientId) return { error: 'invalid_grant' };
		return issue(grant, now);
	}
	return { error: 'unsupported_grant_type' };
}

/** An authorize request as the consent page needs it, checked; or why it cannot be shown. `mayWrite` is whether writing can be offered at all: an app that asked only to read is never given more. */
export type AuthorizeRequest = { client: Client; clientId: string; redirect: string; challenge: string; state: string | null; mayWrite: boolean };
export function checkAuthorize(q: URLSearchParams): AuthorizeRequest | { error: string } {
	const clientId = q.get('client_id') ?? '';
	const client = unseal<Client>('client', clientId);
	if (!client) return { error: 'This app is not registered with Ledger.' };
	const redirect = q.get('redirect_uri') ?? '';
	if (!client.redirects.includes(redirect)) return { error: 'That return address was not registered by this app.' };
	if (q.get('response_type') !== 'code') return { error: 'Only the code flow is supported.' };
	const challenge = q.get('code_challenge') ?? '';
	if (q.get('code_challenge_method') !== 'S256' || !/^[A-Za-z0-9\-_]{43}$/.test(challenge)) return { error: 'PKCE with S256 is required.' };
	const scopes = (q.get('scope') ?? '').split(' ').filter(Boolean);
	return { client, clientId, redirect, challenge, state: q.get('state'), mayWrite: !scopes.length || scopes.includes(WRITE) };
}

/** The bearer token on a request, verified: whose ledger, and whether it may write; or null. */
export function bearerGrant(header: string | null, now = Date.now()): { uid: string; write: boolean } | null {
	const m = header?.match(/^Bearer\s+(\S+)$/i);
	const g = m && unseal<Grant>('access', m[1], now);
	return g ? { uid: g.uid, write: g.write === true } : null;
}

/** The authorization server's metadata (RFC 8414), for an issuer at this origin. */
export const serverMetadata = (origin: string) => ({
	issuer: origin,
	authorization_endpoint: `${origin}/oauth/authorize`,
	token_endpoint: `${origin}/oauth/token`,
	registration_endpoint: `${origin}/oauth/register`,
	response_types_supported: ['code'],
	grant_types_supported: ['authorization_code', 'refresh_token'],
	code_challenge_methods_supported: ['S256'],
	token_endpoint_auth_methods_supported: ['none'],
	scopes_supported: SCOPES
});

/** The MCP endpoint's protected-resource metadata (RFC 9728): where to sign in for it. */
export const resourceMetadata = (origin: string) => ({
	resource: `${origin}/mcp`,
	authorization_servers: [origin],
	scopes_supported: SCOPES,
	bearer_methods_supported: ['header']
});
