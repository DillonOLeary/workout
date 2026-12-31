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
