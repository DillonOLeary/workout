import { describe, expect, it } from 'vitest';
import { addDays, dayOf, daysBetween, instantOf } from './day';

const NY = 'America/New_York';
const at = (day: string, h: number, m = 0) => new Date(instantOf(Date.parse(day), h * 60 + m, NY)).toISOString();

describe('a day in a zone', () => {
	it('is the date on the wall there', () => {
		expect(dayOf('2026-08-22T01:00:00Z', NY)).toBe(Date.parse('2026-08-21'));
		expect(dayOf('2026-08-22T01:00:00Z', 'Asia/Tokyo')).toBe(Date.parse('2026-08-22'));
		expect(daysBetween(dayOf('2026-10-31T12:00:00Z', NY), dayOf('2026-11-02T12:00:00Z', NY))).toBe(2);
		expect(addDays(Date.parse('2026-12-31'), 1)).toBe(Date.parse('2027-01-01'));
	});
	it('goes back from a clock to the moment, summer, winter and the days between', () => {
		expect(at('2026-08-21', 21)).toBe('2026-08-22T01:00:00.000Z');
		expect(at('2026-12-31', 18, 30)).toBe('2026-12-31T23:30:00.000Z');
		// clocks go back at 2 am on Nov 1, forward at 2 am on Mar 8
		expect(at('2026-11-01', 0, 30)).toBe('2026-11-01T04:30:00.000Z');
		expect(at('2026-11-01', 18)).toBe('2026-11-01T23:00:00.000Z');
		expect(at('2026-03-08', 1)).toBe('2026-03-08T06:00:00.000Z');
		expect(at('2026-03-08', 4)).toBe('2026-03-08T08:00:00.000Z');
	});
});
