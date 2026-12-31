/** Where the login page sends you once signed in: back to an OAuth consent page that sent you there, or Today. Nothing else, so the param cannot open a redirect. */
export function nextAfterLogin(raw: string | null): string {
	return raw && raw.startsWith('/oauth/authorize?') ? raw : '/';
}
