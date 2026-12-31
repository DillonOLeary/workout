// SvelteKit's own origin check is off (`csrf.trustedOrigins: ['*']` in vite.config.ts) because it runs before hooks.server.ts and refuses the OAuth
// token endpoint, whose client posts a form with no Origin. This is the same check, kit's form types and methods, with that one path exempt.
const FORM_TYPES = ['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain', 'application/x-sveltekit-formdata'];
const UNSAFE = ['POST', 'PUT', 'PATCH', 'DELETE'];
/** A form-typed write from another origin, anywhere but /oauth/token — what the CSRF check refuses. */
export function crossSiteForm(request: Request, url: URL): boolean {
	if (!UNSAFE.includes(request.method) || url.pathname === '/oauth/token') return false;
	const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
	return FORM_TYPES.includes(type) && request.headers.get('origin') !== url.origin;
}
