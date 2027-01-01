import { env } from '$env/dynamic/private';
import type { Zone } from '$lib/domain/day';

/** The zone the ledger's days are in when no browser is there to say: a Worker's own clock is UTC. */
export const homeZone = (): Zone => env.HOME_TZ || 'America/New_York';
