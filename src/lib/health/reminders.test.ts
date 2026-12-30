import { describe, expect, test } from 'vitest';
import { findOccurrence } from './recurrence';
import { dueReminders, givenText } from './reminders';
import { at, dose, rec, series } from './testkit';
import type { Override, Series } from './types';

const texts = (s: Series, t: string) => dueReminders([s], at(t)).map((r) => r.text);
const vaccine = (p: Partial<Series> = {}) => series({ kind: 'vaccine', title: 'Від сказу', start: '2027-01-09', rec: rec({ freq: 'year' }), notify: [1440, 20160], ...p });

test('texts', () => {
	expect(texts(series({ start: '2026-12-30' }), '2026-12-30T09:00')).toEqual(['💊 Від кліщів: сьогодні.']);
	expect(texts(series({ title: 'Антибіотик', start: '2026-12-30', times: ['08:00'], rec: rec({ freq: 'day' }) }), '2026-12-30T08:00')).toEqual(['💊 Антибіотик: сьогодні о 08:00.']);
	expect(texts(vaccine(), '2026-12-26T09:00')).toEqual(['💉 Від сказу: за 2 тижні, 9 січня 2027. Час записатися до лікаря.']);
	expect(texts(vaccine(), '2027-01-08T09:00')).toEqual(['💉 Від сказу: завтра.']);
	expect(texts(series({ start: '2026-12-26' }), '2026-12-30T09:00')).toEqual(['💊 Від кліщів: досі не дано, прострочено 4 дні.']);
	expect(texts(vaccine({ notify: [10080] }), '2027-01-02T09:00')).toEqual(['💉 Від сказу: за тиждень, 9 січня. Час записатися до лікаря.']);
});

test('keys: the offset for an own reminder, the day for an overdue one', () => {
	expect(dueReminders([series({ start: '2026-12-30' })], at('2026-12-30T09:00'))).toEqual([
		{ seriesId: 1, keyDate: '2026-12-30', keyIdx: 0, dueAt: '2026-12-30T09:00', reminder: '0', text: '💊 Від кліщів: сьогодні.' }
	]);
	expect(dueReminders([series({ start: '2026-12-26', times: ['08:00'] })], at('2026-12-30T09:00'))[0]).toMatchObject({
		keyDate: '2026-12-26', dueAt: '2026-12-26T08:00', reminder: 'late:2026-12-30'
	});
});

test('window: from the moment for two hours', () => {
	expect(['08:59', '09:00', '11:00', '11:01'].map((t) => texts(series({ start: '2026-12-30' }), `2026-12-30T${t}`).length)).toEqual([0, 1, 1, 0]);
});

test('a series created after the moment does not remind about it', () => {
	expect(texts(series({ start: '2026-12-30', createdAt: '2026-12-30T10:00' }), '2026-12-30T10:01')).toEqual([]);
});

test('a night dose reminds in quiet hours, the 30-minute notice may be the day before', () => {
	const s = series({ start: '2026-12-31', times: ['00:15'], notify: [0, 30, 1440] });
	expect(texts(s, '2026-12-30T23:45')).toEqual(['💊 Від кліщів: завтра о 00:15.']);
	expect(texts(s, '2026-12-30T00:15')).toEqual(['💊 Від кліщів: завтра о 00:15.']);
	// о 00:15 у вікні ще й 30-хвилинне: дубль відсіює позначка в базі
	expect(texts(s, '2026-12-31T00:15')).toEqual(['💊 Від кліщів: сьогодні о 00:15.', '💊 Від кліщів: сьогодні о 00:15.']);
	expect(dueReminders([s], at('2026-12-30T00:15')).map((r) => r.reminder)).toEqual(['1440']);
	expect(dueReminders([s], at('2026-12-31T00:15')).map((r) => r.reminder)).toEqual(['0', '30']);
});

test('an event without a time gives one reminder at 09:00 the next day', () => {
	expect(texts(series({ start: '2026-12-30' }), '2026-12-31T09:00')).toEqual(['💊 Від кліщів: досі не дано, прострочено 1 день.']);
});

test('only a vaccine notice weeks ahead asks to book a visit', () => {
	const pill = series({ start: '2027-01-09', notify: [10080, 20160] });
	expect([texts(pill, '2026-12-26T09:00'), texts(pill, '2027-01-02T09:00')]).toEqual([
		['💊 Від кліщів: за 2 тижні, 9 січня 2027.'],
		['💊 Від кліщів: за тиждень, 9 січня.']
	]);
});

test('two offsets due at one tick are two reminders', () => {
	const s = series({ start: '2026-12-30', times: ['10:00'], notify: [0, 30, 60] });
	expect(dueReminders([s], at('2026-12-30T10:00')).map((r) => r.reminder).sort()).toEqual(['0', '30', '60']);
});

test('an event without a time ignores the 30 and 60 minute offsets', () => {
	const s = series({ start: '2026-12-30', notify: [30, 60] });
	expect(['08:00', '08:30', '09:00'].flatMap((t) => texts(s, `2026-12-30T${t}`))).toEqual([]);
});

test('overdue reminds for seven days, then keeps silent', () => {
	expect(['2027-01-02', '2027-01-03'].map((d) => texts(series({ start: '2026-12-26' }), `${d}T09:00`).length)).toEqual([1, 0]);
});

test('overdue starts at the first 09:00 when a full day has passed', () => {
	const count = (time: string, d: string) => texts(series({ start: '2026-12-29', times: [time], notify: [] }), `${d}T09:00`).length;
	expect([count('09:00', '2026-12-30'), count('10:00', '2026-12-30'), count('10:00', '2026-12-31')]).toEqual([1, 0, 1]);
	// подія стає простроченою о 10:00, але нагадування чекає наступних 09:00
	expect(texts(series({ start: '2026-12-29', times: ['10:00'], notify: [] }), '2026-12-30T10:00')).toEqual([]);
});

test('a missed event does not remind', () => {
	const s = series({ start: '2026-12-30', times: ['08:00', '08:30'], rec: null, notify: [0] });
	expect(dueReminders([s], at('2026-12-30T08:45')).map((r) => r.keyIdx)).toEqual([1]);
});

test('given, cancelled and moved events do not remind at the old time; a booked visit does', () => {
	expect(texts(series({ start: '2026-12-30', doses: [dose('2026-12-30')] }), '2026-12-30T09:00')).toEqual([]);
	const o: Override = { keyDate: '2027-01-09', keyIdx: 0, cancelled: false, date: '2027-01-12', time: '10:00', title: 'Від сказу', booked: true };
	const s = vaccine({ overrides: [o] });
	expect([texts(s, '2026-12-29T10:00'), texts(s, '2027-01-08T09:00'), texts(s, '2027-01-11T10:00')]).toEqual([[], [], ['💉 Від сказу: завтра о 10:00.']]);
	expect(texts(vaccine({ overrides: [{ ...o, cancelled: true }] }), '2026-12-26T09:00')).toEqual([]);
});

describe('a series taken over', () => {
	const s = series({ start: '2026-12-30', times: ['10:00'], notify: [0, 1440], continuedAt: '2026-12-29T12:00' });
	test('never reminds from that moment on', () => {
		expect([texts(s, '2026-12-29T12:00'), texts(s, '2026-12-30T10:00'), texts(s, '2027-01-01T09:00')]).toEqual([[], [], []]);
	});
	test('before that moment, events from it on are already silent', () => {
		expect(texts(s, '2026-12-29T10:00')).toEqual([]);
		expect(texts({ ...s, continuedAt: '2026-12-30T10:00' }, '2026-12-29T10:00')).toEqual([]);
	});
	test('before that moment, earlier events still remind', () => {
		expect(texts({ ...s, continuedAt: '2026-12-30T10:01' }, '2026-12-29T10:00')).toEqual(['💊 Від кліщів: завтра о 10:00.']);
	});
});

test('events hidden by activeFrom do not remind', () => {
	const hidden = { start: '2026-12-30', activeFrom: '2026-12-31' };
	expect(texts(series(hidden), '2026-12-30T09:00')).toEqual([]);
	expect(texts(series(hidden), '2027-01-01T09:00')).toEqual([]);
	expect(texts(series(hidden), '2027-01-30T09:00')).toEqual(['💊 Від кліщів: сьогодні.']);
});

test('an event closed by an early record of a later one does not remind', () => {
	const doses = [dose('2027-01-30', { givenDate: '2026-12-30' })];
	const s = series({ start: '2026-12-30', times: ['10:00'], notify: [0, 30], doses });
	expect([texts(s, '2026-12-30T09:30'), texts(s, '2026-12-30T10:00'), texts(s, '2027-01-01T09:00')]).toEqual([[], [], []]);
});

test('offsets are wall-clock across DST changes', () => {
	const on = (start: string, time: string, notify: number[], t: string) => texts(series({ start, times: [time], notify }), t).length;
	// 2027-03-28 о 03:00 годинник переходить на 04:00, 2026-10-25 о 04:00 — на 03:00
	expect(on('2027-03-28', '12:00', [1440], '2027-03-27T12:00')).toBe(1);
	expect(on('2027-03-28', '03:30', [0], '2027-03-28T04:00')).toBe(1);
	expect(on('2026-10-25', '12:00', [1440], '2026-10-24T12:00')).toBe(1);
	expect(on('2026-10-25', '03:30', [60], '2026-10-25T02:30')).toBe(1);
});

test('givenText names the next date, or the next hour today, or nothing', () => {
	const s = series({ start: '2026-12-30', doses: [dose('2026-12-30')] });
	expect(givenText(s, findOccurrence(s, { seriesId: 1, keyDate: '2026-12-30', keyIdx: 0 })!, 'Юра', '2026-12-30')).toBe('💊 Від кліщів: дано, Юра. Наступна 30 січня 2027.');
	const c = series({ title: 'Антибіотик', start: '2026-12-30', times: ['08:00', '20:00'], rec: null, doses: [dose('2026-12-30')] });
	const k = (keyIdx: number) => findOccurrence(c, { seriesId: 1, keyDate: '2026-12-30', keyIdx })!;
	expect(givenText(c, k(0), 'Юра', '2026-12-30')).toBe('💊 Антибіотик: дано, Юра. Наступна сьогодні о 20:00.');
	expect(givenText(c, k(1), 'Юра', '2026-12-30')).toBe('💊 Антибіотик: дано, Юра.');
});

test('givenText for a record of an old event does not name a past date as the next one', () => {
	const s = series({ start: '2026-12-01', rec: rec({ freq: 'day' }), doses: [dose('2026-12-01')] });
	const o = findOccurrence(s, { seriesId: 1, keyDate: '2026-12-01', keyIdx: 0 })!;
	expect(givenText(s, o, 'Юра', '2026-12-30')).toBe('💊 Від кліщів: дано, Юра. Наступна сьогодні.');
});
