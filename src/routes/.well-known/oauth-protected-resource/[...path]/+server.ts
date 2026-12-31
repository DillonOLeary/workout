import { json } from '@sveltejs/kit';
import { resourceMetadata } from '$lib/server/oauth';
import type { RequestHandler } from './$types';

/** Where to sign in for /mcp — asked at the root and, per RFC 9728, at /mcp after it. */
export const GET: RequestHandler = ({ url }) => json(resourceMetadata(url.origin));
