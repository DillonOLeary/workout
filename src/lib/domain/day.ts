/** An IANA zone name, e.g. "America/New_York" — an argument wherever a day is, like `now`: the machine's own zone is UTC on a Worker. */
export type Zone = string;

const DAY = 86_400_000;
// one formatter per zone: building one costs far more than using it
const formats = new Map<Zone, Intl.DateTimeFormat>();

/** The calendar day a moment falls on in `tz`, as that date's UTC midnight — so days subtract and step by 24 hours whatever the clocks did. */
export function dayOf(t: string | number, tz: Zone): number {
	let f = formats.get(tz);
	if (!f) formats.set(tz, (f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' })));
	const [m, d, y] = f.format(typeof t === 'string' ? Date.parse(t) : t).split('/').map(Number);
	return Date.UTC(y, m - 1, d);
}

/** `n` days after a `dayOf` day. */
export const addDays = (day: number, n: number): number => day + n * DAY;

/** Whole calendar days from one `dayOf` day to another. */
export const daysBetween = (from: number, to: number): number => (to - from) / DAY;

const clocks = new Map<Zone, Intl.DateTimeFormat>();
/** How far `tz`'s clock is ahead of UTC at a moment, to the minute. */
function offsetAt(t: number, tz: Zone): number {
	let f = clocks.get(tz);
	if (!f) clocks.set(tz, (f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: 'numeric', minute: 'numeric' })));
	const [h, m] = f.format(t).split(':').map(Number);
	return dayOf(t, tz) + (h * 60 + m) * 60_000 - Math.floor(t / 60_000) * 60_000;
}
/** The moment a clock in `tz` reads so many minutes past midnight on a `dayOf` day — asked twice, because the first guess may sit across a clock change. */
export function instantOf(day: number, minutes: number, tz: Zone): number {
	const wall = day + minutes * 60_000;
	return wall - offsetAt(wall - offsetAt(wall, tz), tz);
}
