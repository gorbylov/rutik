import { expect, test } from 'vitest';
import { findOccurrence, monthModes, occurrences, ruleText, seriesDates } from './recurrence';
import { at, dose, rec, series } from './testkit';
import type { Rec } from './types';

const first = (start: string, r: Partial<Rec>, n: number) => seriesDates({ start, rec: rec(r) }, '2040-01-01').slice(0, n);
const moved = { keyDate: '2026-12-30', keyIdx: 0, cancelled: false, date: '2027-06-05', time: '10:00', title: 'Від кліщів', booked: true };

test('a short month uses its last day and the original day returns', () => {
	expect(first('2027-01-31', { freq: 'month' }, 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
	expect(first('2026-11-30', { freq: 'month', n: 3 }, 4)).toEqual(['2026-11-30', '2027-02-28', '2027-05-30', '2027-08-30']);
});

test('29 February', () => {
	expect(first('2028-02-29', { freq: 'year' }, 5)).toEqual(['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
});

test('last and fourth Wednesday', () => {
	expect(first('2026-12-30', { freq: 'month', mode: 'last' }, 4)).toEqual(['2026-12-30', '2027-01-27', '2027-02-24', '2027-03-31']);
	expect(first('2027-01-27', { freq: 'month', mode: 'nth' }, 4)).toEqual(['2027-01-27', '2027-02-24', '2027-03-24', '2027-04-28']);
});

test('weekdays: every second week, and days before the start are skipped', () => {
	expect(first('2026-12-30', { freq: 'week', n: 2, weekdays: [2, 4] }, 5)).toEqual(['2026-12-30', '2027-01-01', '2027-01-13', '2027-01-15', '2027-01-27']);
	expect(first('2026-12-30', { freq: 'week', weekdays: [0, 2] }, 4)).toEqual(['2026-12-30', '2027-01-04', '2027-01-06', '2027-01-11']);
});

test('ends: until is inclusive, count counts days', () => {
	expect(first('2026-12-28', { freq: 'day', end: { type: 'until', date: '2026-12-30' } }, 9)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30']);
	const s = series({ start: '2026-12-28', times: ['08:00', '20:00'], rec: rec({ freq: 'day', end: { type: 'count', count: 7 } }) });
	const o = occurrences([s], '2026-12-01', '2027-02-01');
	expect([o.length, o.at(-1)!.date, o.at(-1)!.time, o.at(-1)!.keyIdx]).toEqual([14, '2027-01-03', '20:00', 1]);
});

test('ends stop a weekly rule inside a week', () => {
	expect(first('2026-12-30', { freq: 'week', weekdays: [2, 4], end: { type: 'until', date: '2027-01-06' } }, 9))
		.toEqual(['2026-12-30', '2027-01-01', '2027-01-06']);
	expect(first('2026-12-30', { freq: 'week', weekdays: [2, 4], end: { type: 'count', count: 3 } }, 9))
		.toEqual(['2026-12-30', '2027-01-01', '2027-01-06']);
});

test('a long range is complete', () => {
	const days = seriesDates({ start: '2000-01-01', rec: rec({ freq: 'day' }) }, '2100-12-31');
	expect([days.length, days.at(-1)]).toEqual([36890, '2100-12-31']);
});

test('no repeat gives one day', () => {
	expect(seriesDates({ start: '2026-12-30', rec: null }, '2040-01-01')).toEqual(['2026-12-30']);
	expect(seriesDates({ start: '2026-12-30', rec: null }, '2026-12-29')).toEqual([]);
});

test('a clock change does not move the hour', () => {
	const s = series({ start: '2027-03-27', times: ['08:00'], rec: rec({ freq: 'day' }) });
	expect(occurrences([s], '2027-03-27', '2027-03-29').map((o) => `${o.date} ${o.time}`)).toEqual(['2027-03-27 08:00', '2027-03-28 08:00', '2027-03-29 08:00']);
});

test('occurrences are ordered by date and time, all-day first', () => {
	const timed = series({ id: 1, start: '2027-01-02', times: ['08:00'], rec: null });
	const allDay = series({ id: 2, start: '2027-01-02', rec: null });
	const earlier = series({ id: 3, start: '2027-01-01', times: ['22:00'], rec: null });
	expect(occurrences([timed, allDay, earlier], '2027-01-01', '2027-01-02').map((o) => o.seriesId)).toEqual([3, 2, 1]);
});

test('overrides: moved keeps its key, cancelled disappears', () => {
	const s = series({ overrides: [moved, { ...moved, keyDate: '2027-01-30', cancelled: true }] });
	expect(occurrences([s], '2026-12-01', '2027-02-27')).toEqual([]);
	expect(occurrences([s], '2027-06-05', '2027-06-05')).toMatchObject([{ keyDate: '2026-12-30', time: '10:00', booked: true }]);
});

test('an event moved far back shows although its key is after the range', () => {
	const s = series({ overrides: [{ ...moved, keyDate: '2030-06-30', date: '2027-01-02' }] });
	expect(occurrences([s], '2027-01-01', '2027-01-03')).toMatchObject([{ keyDate: '2030-06-30', date: '2027-01-02', orphan: false }]);
});

test('a dose outside the rule stays as an orphan; undone days before activeFrom are hidden', () => {
	const s = series({ start: '2026-10-05', activeFrom: '2026-12-01', doses: [dose('2026-10-17')] });
	expect(occurrences([s], '2026-10-01', '2026-12-31').map((o) => [o.date, o.orphan])).toEqual([['2026-10-17', true], ['2026-12-05', false]]);
});

test('an orphan has no time and sits on the day it was given', () => {
	const s = series({ times: ['08:00'], rec: null, doses: [dose('2026-07-30', { keyIdx: 1, givenDate: '2026-08-02' })] });
	expect(occurrences([s], '2026-08-02', '2026-08-02')).toMatchObject([{ keyIdx: 1, date: '2026-08-02', time: null, orphan: true, booked: false }]);
});

test('a dose keeps a cancelled, moved or old event visible on its date', () => {
	const s = series({
		activeFrom: '2027-03-01',
		overrides: [{ ...moved, cancelled: true }],
		doses: [dose('2026-12-30'), dose('2027-01-30')]
	});
	expect(occurrences([s], '2026-12-01', '2027-02-27').map((o) => o.date)).toEqual(['2027-01-30']);
	expect(occurrences([s], '2027-06-05', '2027-06-05')).toMatchObject([{ keyDate: '2026-12-30', orphan: false, dose: { userName: 'Юра' } }]);
});

test('an override for a day the rule no longer yields is not shown', () => {
	const s = series({ overrides: [{ ...moved, keyDate: '2026-12-29' }] });
	expect(occurrences([s], '2027-06-05', '2027-06-05')).toEqual([]);
	expect(findOccurrence(s, { seriesId: 1, keyDate: '2026-12-29', keyIdx: 0 })).toBeNull();
});

test('findOccurrence returns the event wherever it was moved', () => {
	const s = series({ overrides: [moved] });
	expect(findOccurrence(s, { seriesId: 1, keyDate: '2026-12-30', keyIdx: 0 })).toMatchObject({ date: '2027-06-05', kind: 'pill' });
	expect(findOccurrence(s, { seriesId: 2, keyDate: '2026-12-30', keyIdx: 0 })).toBeNull();
	expect(findOccurrence(s, { seriesId: 1, keyDate: '2026-12-30', keyIdx: 1 })).toBeNull();
});

test('monthModes', () => {
	expect(monthModes('2026-12-30')).toEqual(['date', 'last']);
	expect(monthModes('2027-01-27')).toEqual(['date', 'nth', 'last']);
	expect(monthModes('2026-12-09')).toEqual(['date', 'nth']);
});

test.each([
	['2026-12-30', null, 'не повторюється'],
	['2026-12-30', rec({ freq: 'day' }), 'щодня'],
	['2026-12-30', rec({ freq: 'day', n: 3 }), 'кожні 3 дні'],
	['2026-12-30', rec({ freq: 'week', weekdays: [2] }), 'щотижня в середу'],
	['2026-12-30', rec({ freq: 'week', n: 2, weekdays: [2, 4] }), 'кожні 2 тижні: ср, пт'],
	['2026-12-30', rec({ freq: 'month' }), 'щомісяця 30 числа'],
	['2026-12-30', rec({ freq: 'month', mode: 'last' }), 'щомісяця в останню середу'],
	['2027-01-26', rec({ freq: 'month', mode: 'nth' }), 'щомісяця в четвертий вівторок'],
	['2026-12-30', rec({ freq: 'year' }), 'щороку 30 грудня'],
	['2026-12-28', rec({ freq: 'day', end: { type: 'count', count: 7 } }), 'щодня, 7 разів'],
	['2026-12-28', rec({ freq: 'day', end: { type: 'until', date: '2027-01-03' } }), 'щодня, до 3 січня 2027']
])('ruleText %#', (start, r, text) => {
	expect(ruleText({ start, rec: r }, '2026-12-30')).toBe(text);
});

test('testkit at', () => {
	expect(at('2026-12-30T09:05')).toEqual({ date: '2026-12-30', min: 545 });
});
