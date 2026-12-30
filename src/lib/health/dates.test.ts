import { expect, test } from 'vitest';
import { addMonths, daysBetween, fmtDate, localNow, nDays, relDay } from './dates';

test('relDay', () => {
	expect(['2026-12-30', '2026-12-31', '2026-12-29', '2027-01-12', '2026-12-26'].map((d) => relDay(d, '2026-12-30')))
		.toEqual(['сьогодні', 'завтра', 'вчора', 'через 13 днів', '4 дні тому']);
});

test('fmtDate', () => {
	expect([fmtDate('2026-12-30', '2026-12-30'), fmtDate('2027-01-09', '2026-12-30')]).toEqual(['30 грудня', '9 січня 2027']);
});

test('nDays', () => {
	expect([1, 4, 11, 21].map(nDays)).toEqual(['1 день', '4 дні', '11 днів', '21 день']);
});

test('localNow uses the calendar day after midnight', () => {
	expect(localNow(new Date('2026-12-30T22:15:00Z'), 'Europe/Kyiv')).toEqual({ date: '2026-12-31', min: 15 });
});

test('addMonths clamps to the last day and crosses the year', () => {
	expect([addMonths('2026-12-31', 2), addMonths('2028-01-31', 1), addMonths('2026-03-15', 0)])
		.toEqual(['2027-02-28', '2028-02-29', '2026-03-15']);
});

test('daysBetween is signed and ignores clock changes', () => {
	expect([daysBetween('2027-03-27', '2027-03-29'), daysBetween('2027-01-01', '2026-12-30')]).toEqual([2, -2]);
});
