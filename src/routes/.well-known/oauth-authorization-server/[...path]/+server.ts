import { json } from '@sveltejs/kit';
import { serverMetadata } from '$lib/server/oauth';
import type { RequestHandler } from './$types';

/** The OAuth server's endpoints, for a client that found it through the resource metadata. */
export const GET: RequestHandler = ({ url }) => json(serverMetadata(url.origin));
