import { describe, expect, it } from 'vitest';
import { backdated, stampDiscipline, stampRounds, stampedAt } from './stamp';

const NOW = Date.parse('2026-10-04T18:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();

describe('stampedAt — the moment a set was done, not the moment it arrived', () => {
	it('keeps the phone’s tap time when it is plausible', () => {
		expect(stampedAt(iso(NOW - 4 * 60_000), NOW)).toBe(iso(NOW - 4 * 60_000));
		expect(stampedAt(iso(NOW + 60_000), NOW)).toBe(iso(NOW + 60_000));
	});
	it('falls back to now for nothing, nonsense, the far past or the future', () => {
		for (const raw of [null, '', 'yesterday', iso(NOW - 13 * 3_600_000), iso(NOW + 5 * 60_000)]) expect(stampedAt(raw, NOW)).toBe(iso(NOW));
	});
});

describe('what a session is stamped with', () => {
	it('takes a past time within the fortnight, and nothing ahead of now', () => {
		expect(backdated(iso(NOW - 13 * 86_400_000), NOW)).toBe(iso(NOW - 13 * 86_400_000));
		for (const raw of [null, 'yesterday', iso(NOW - 15 * 86_400_000), iso(NOW + 5 * 60_000)]) expect(backdated(raw, NOW)).toBeNull();
	});
	it('says what a routine is, but never for one off the menu', () => {
		expect(stampDiscipline('ab-fullbody-v1', 'A')).toBe('lift');
		expect(stampDiscipline('ab-fullbody-v1', 'studio')).toBe('yoga');
		expect(stampDiscipline('ab-fullbody-v1', 'invicta')).toBeUndefined();
		expect(stampDiscipline('gone', 'A')).toBeUndefined();
	});
	it('gives a circuit one of its levels and straight sets none', () => {
		expect(stampRounds('ab-fullbody-v1', { routine: 'A' })).toEqual({ routine: 'A' });
		expect(stampRounds('ab-fullbody-v1', { routine: 'A', rounds: 3 })).toBeNull();
		expect(stampRounds('ab-fullbody-v1', { routine: 'invicta' })).toEqual({ routine: 'invicta', rounds: 3 });
		expect(stampRounds('ab-fullbody-v1', { routine: 'invicta', rounds: 4 })).toBeNull();
	});
});
