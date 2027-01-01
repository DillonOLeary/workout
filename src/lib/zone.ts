import { browser } from '$app/environment';
import type { Zone } from '$lib/domain/day';

/** Where a phone leaves its zone for the server: a screen is drawn there first, and a Worker's own clock is UTC. */
export const ZONE_COOKIE = 'tz';

/** The zone of the device a screen is on, passed to the domain beside `Date.now()`; while the server draws it, the one the phone last left. */
export const deviceZone = (left: Zone): Zone => (browser ? Intl.DateTimeFormat().resolvedOptions().timeZone : left);

/** Leaves this device's zone for the server's next first paint. */
export function leaveZone(): void {
	document.cookie = `${ZONE_COOKIE}=${encodeURIComponent(deviceZone(''))}; path=/; max-age=34560000; samesite=lax`;
}

/** A zone a cookie claims, if the clock knows it. */
export function zoneOr(claimed: string | undefined, otherwise: Zone): Zone {
	if (!claimed) return otherwise;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: claimed });
		return claimed;
	} catch {
		return otherwise;
	}
}
