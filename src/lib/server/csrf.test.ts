import { describe, expect, it } from 'vitest';
import { crossSiteForm } from './csrf';

const url = (path: string) => new URL(`https://ledger.dillonoleary.com${path}`);
const post = (headers: Record<string, string>) => new Request('https://ledger.dillonoleary.com/', { method: 'POST', headers });

describe('the CSRF check in the hook', () => {
	it('refuses a form posted from another origin, or from none', () => {
		expect(crossSiteForm(post({ 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example' }), url('/'))).toBe(true);
		expect(crossSiteForm(post({ 'content-type': 'multipart/form-data; boundary=x' }), url('/plan'))).toBe(true);
	});
	it('lets a same-origin form, JSON, and the token endpoint through', () => {
		expect(crossSiteForm(post({ 'content-type': 'application/x-www-form-urlencoded', origin: 'https://ledger.dillonoleary.com' }), url('/'))).toBe(false);
		expect(crossSiteForm(post({ 'content-type': 'application/json' }), url('/mcp'))).toBe(false);
		expect(crossSiteForm(post({ 'content-type': 'application/x-www-form-urlencoded' }), url('/oauth/token'))).toBe(false);
	});
});
