// Стани подій, список екрана «Здоров'я» і позначка головної.
import { describe, expect, test } from 'vitest';
import { agenda, homeChip, KIND_EMOJI, lastDose, nextAfter, pendingOf, statusOf } from './status';
import { occurrences } from './recurrence';
import { at, dose, rec, series } from './testkit';
import type { Occurrence, Series } from './types';

const course = (p: Partial<Series> = {}) => series({ id: 5, title: 'Антибіотик', start: '2026-12-28', times: ['08:00', '22:30'], rec: rec({ freq: 'day', end: { type: 'count', count: 3 } }), ...p });
const keyOf = (o: Occurrence | null) => o && `${o.keyDate}/${o.keyIdx}`;
test('the evening dose waits past midnight until the next one', () => {
	expect(keyOf(pendingOf(course(), at('2026-12-29T00:15')))).toBe('2026-12-28/1');
	expect(keyOf(pendingOf(course(), at('2026-12-29T08:00')))).toBe('2026-12-29/0');
});
test('a skipped dose becomes missed and is never pending with the next', () => {
	const s = course(), now = at('2026-12-28T23:00');
	expect(occurrences([s], '2026-12-28', '2026-12-28').map((o) => statusOf(o, s, now))).toEqual(['missed', 'due']);
});
test('the last dose of a daily course stops waiting after a day', () => {
	expect(keyOf(pendingOf(course(), at('2026-12-31T22:29')))).toBe('2026-12-30/1');
	expect(pendingOf(course(), at('2026-12-31T22:30'))).toBeNull();
});
test('a dose given out of order: a later given one closes the earlier', () => {
	expect(pendingOf(course({ doses: [dose('2026-12-28', { keyIdx: 1 })] }), at('2026-12-28T23:00'))).toBeNull();
});
test('a vaccine forgotten for months stays late', () => {
	const s = series({ kind: 'vaccine', title: 'Від сказу', start: '2026-03-06', rec: rec({ freq: 'year' }) });
	expect(statusOf(pendingOf(s, at('2026-12-30T09:00'))!, s, at('2026-12-30T09:00'))).toBe('late');
	expect(homeChip([s], at('2026-12-30T09:00'))).toMatchObject({ tone: 'late', text: '💉 Від сказу: прострочено' });
});
test('all-day: due on its day, late the next', () => {
	const s = series({ start: '2026-12-30' });
	expect(['2026-12-30T00:00', '2026-12-30T23:59', '2026-12-31T00:00'].map((t) => statusOf(pendingOf(s, at(t))!, s, at(t)))).toEqual(['due', 'due', 'late']);
});
test('home chip', () => {
	const now = at('2026-12-30T09:00'), tick = series({ start: '2026-12-30' }), c = course({ start: '2026-12-30' });
	expect(homeChip([tick], now)).toEqual({ tone: 'plain', text: '💊 Від кліщів: сьогодні', key: { seriesId: 1, keyDate: '2026-12-30', keyIdx: 0 } });
	expect(homeChip([c], now)?.text).toBe('💊 Антибіотик: о 08:00');
	expect(homeChip([tick, c], now)).toEqual({ tone: 'plain', text: '💊 2 справи', key: null });
	expect(homeChip([series({ start: '2026-12-30', doses: [dose('2026-12-30')] })], now)).toMatchObject({ tone: 'done', text: '💊 дано, Юра' });
	expect(homeChip([series({ start: '2027-01-12' })], now)).toBeNull();
	expect(homeChip([], now)).toBeNull();
});
test('a vaccine shows on home from its earliest notification until booked', () => {
	const v = series({ kind: 'vaccine', title: 'Від сказу', start: '2027-01-09', rec: rec({ freq: 'year' }), notify: [20160, 1440] });
	expect(homeChip([v], at('2026-12-26T08:59'))).toBeNull();
	expect(homeChip([v], at('2026-12-30T09:00'))?.text).toBe('💉 Від сказу: через 10 днів');
	const booked = { keyDate: '2027-01-09', keyIdx: 0, cancelled: false, date: '2027-01-08', time: '10:00', title: 'Від сказу', booked: true };
	expect(homeChip([{ ...v, overrides: [booked] }], at('2026-12-30T09:00'))).toBeNull();
});
test('agenda: overdue is pinned in any month, past months show what was given', () => {
	const s = series({ start: '2026-11-26', doses: [dose('2026-11-26')] }), now = at('2026-12-30T09:00');
	expect(agenda([s], now, null).pinned.map((r) => r.caption)).toEqual(['прострочено 4 дні']);
	expect(agenda([s], now, null).days[0].date).toBe('2027-01-26');
	const past = agenda([s], now, '2026-11');
	expect(past.pinned).toHaveLength(1);
	expect(past.days.slice(0, 2).map((d) => [d.date, d.rows[0].caption])).toEqual([['2026-11-26', 'дано, Юра'], ['2026-12-26', 'прострочено 4 дні']]);
});
test('agenda stops at 45 days with events', () => {
	expect(agenda([series({ start: '2026-12-30', rec: rec({ freq: 'day' }) })], at('2026-12-30T09:00'), null).days).toHaveLength(45);
});

describe('pendingOf', () => {
	test('an orphan record neither waits nor closes the earlier event', () => {
		const s = series({ start: '2026-12-01', doses: [dose('2026-12-15')] });
		expect(keyOf(pendingOf(s, at('2026-12-30T09:00')))).toBe('2026-12-01/0');
	});
	test('a one-off vaccine forgotten for years is still found', () => {
		const s = series({ kind: 'vaccine', start: '2022-05-01', rec: null });
		expect(keyOf(pendingOf(s, at('2026-12-30T09:00')))).toBe('2022-05-01/0');
	});
	test('order follows the moved date, not the key', () => {
		const moved = { keyDate: '2026-12-28', keyIdx: 0, cancelled: false, date: '2026-12-29', time: '12:00', title: '', booked: false };
		expect(keyOf(pendingOf(course({ overrides: [moved] }), at('2026-12-29T13:00')))).toBe('2026-12-28/0');
	});
});

describe('nextAfter and lastDose', () => {
	const first = (s = course()) => occurrences([s], '2026-12-28', '2026-12-28')[0];
	test('the next event without a record, strictly after', () => {
		expect(keyOf(nextAfter(course(), first()))).toBe('2026-12-28/1');
		const s = course({ doses: [dose('2026-12-28', { keyIdx: 1 })] });
		expect(keyOf(nextAfter(s, first(s)))).toBe('2026-12-29/0');
	});
	test('a long step is still found, a finished series gives null', () => {
		const long = series({ kind: 'vaccine', start: '2026-12-28', rec: rec({ freq: 'year', n: 5 }) });
		expect(keyOf(nextAfter(long, first(long)))).toBe('2031-12-28/0');
		const one = series({ start: '2026-12-28', rec: null });
		expect(nextAfter(one, first(one))).toBeNull();
	});
	test('lastDose goes by the day given, then by the time of the record', () => {
		const last = dose('2026-08-30', { givenAt: '2026-08-30T09:00' });
		const backfill = dose('2026-07-30', { givenAt: '2026-09-01T10:00' });
		expect(lastDose(series({ doses: [last, backfill] }))).toBe(last);
		const sameDay = dose('2026-09-30', { givenDate: '2026-08-30', givenAt: '2026-08-30T21:00' });
		expect(lastDose(series({ doses: [sameDay, last] }))).toBe(sameDay);
		expect(lastDose(series())).toBeNull();
	});
});

describe('captions', () => {
	const captions = (s: Series, now: string) => agenda([s], at(now), '2026-12').days.flatMap((d) => d.rows.map((r) => r.caption));
	test('the hour goes first', () => {
		expect(captions(course({ doses: [dose('2026-12-28')] }), '2026-12-29T09:00').slice(0, 5)).toEqual(['08:00, дано, Юра', '22:30, не дано', '08:00, час дати', '22:30', '08:00']);
	});
	test('yesterday, planned without an hour, booked', () => {
		expect(captions(course(), '2026-12-29T00:15')[1]).toBe('22:30, вчора, час дати');
		expect(captions(series({ start: '2026-12-31', rec: null }), '2026-12-30T09:00')).toEqual(['завтра']);
		const v = series({ kind: 'vaccine', start: '2026-12-31', rec: null });
		const booked = { keyDate: '2026-12-31', keyIdx: 0, cancelled: false, date: '2026-12-31', time: null, title: '', booked: true };
		expect(captions({ ...v, overrides: [booked] }, '2026-12-30T09:00')).toEqual(['завтра, записані до лікаря']);
		expect(captions({ ...v, overrides: [{ ...booked, time: '10:00' }] }, '2026-12-30T09:00')).toEqual(['10:00, записані до лікаря']);
	});
});

test('agenda from today keeps today in the days and reaches 400 days ahead', () => {
	const today = agenda([series({ start: '2026-12-30', rec: rec({ freq: 'year' }) })], at('2026-12-30T09:00'), null);
	expect(today.pinned).toEqual([]);
	expect(today.days.map((d) => d.date)).toEqual(['2026-12-30', '2027-12-30']);
});
test('one emoji per kind', () => {
	expect(KIND_EMOJI).toEqual({ pill: '💊', vaccine: '💉' });
});

describe('a later event recorded early', () => {
	const now = at('2026-12-30T09:00');
	const early = (givenDate: string) => series({ start: '2026-12-01', doses: [dose('2027-01-01', { givenDate })] });
	test('one time a day: the earlier one stops waiting, so no second pill is asked for', () => {
		const s = early('2026-12-30');
		expect(pendingOf(s, now)).toBeNull();
		expect(statusOf(occurrences([s], '2026-12-01', '2026-12-01')[0], s, now)).toBe('missed');
		expect(homeChip([s], now)).toMatchObject({ tone: 'done', text: '💊 дано, Юра' });
		expect(pendingOf(early('2026-12-01'), now)).toBeNull();
		expect(pendingOf({ ...s, times: ['08:00'] }, now)).toBeNull();
	});
	test('a record made before the pending date does not close it', () => {
		expect(keyOf(pendingOf(early('2026-11-30'), now))).toBe('2026-12-01/0');
	});
	test('several times a day: the evening dose marked early keeps the morning one', () => {
		const s = course({ doses: [dose('2026-12-28', { keyIdx: 1 })] });
		expect(keyOf(pendingOf(s, at('2026-12-28T09:00')))).toBe('2026-12-28/0');
	});
});

describe('home chip details', () => {
	test('a timed dose from yesterday says so', () => {
		expect(homeChip([course()], at('2026-12-29T00:15'))?.text).toBe('💊 Антибіотик: вчора о 22:30');
	});
	test('one near vaccine event per series, the nearest', () => {
		const v = series({ kind: 'vaccine', title: 'Крапля', start: '2027-01-02', rec: rec({ freq: 'week', weekdays: [5] }), notify: [20160] });
		expect(homeChip([v], at('2026-12-30T09:00'))).toEqual({ tone: 'plain', text: '💉 Крапля: через 3 дні', key: { seriesId: 1, keyDate: '2027-01-02', keyIdx: 0 } });
	});
	test('late, due and a near vaccine count together as late', () => {
		const list = [
			series({ id: 1, start: '2026-12-01' }),
			series({ id: 2, start: '2026-12-30' }),
			series({ id: 3, kind: 'vaccine', start: '2027-01-09', rec: null, notify: [20160] })
		];
		expect(homeChip(list, at('2026-12-30T09:00'))).toEqual({ tone: 'late', text: '💊 3 справи', key: null });
	});
});

test('activeFrom hides earlier undone events from pending and the agenda', () => {
	const s = series({ start: '2026-10-01', activeFrom: '2026-12-15' }), now = at('2026-12-30T09:00');
	expect(pendingOf(s, now)).toBeNull();
	expect(agenda([s], now, '2026-10').pinned).toEqual([]);
	expect(agenda([s], now, '2026-10').days[0].date).toBe('2027-01-01');
});
test('agenda of a future month starts at its first day and keeps the overdue pinned', () => {
	const a = agenda([series({ start: '2026-12-01' })], at('2026-12-30T09:00'), '2027-03');
	expect(a.pinned.map((r) => r.o.date)).toEqual(['2026-12-01']);
	expect([a.days[0].date, a.days[0].rows[0].status]).toEqual(['2027-03-01', 'plan']);
});
test('a continued series asks only until the next one takes over', () => {
	const s = series({ start: '2026-12-29', times: ['22:30'], rec: rec({ freq: 'day', end: { type: 'until', date: '2026-12-29' } }), continuedAt: '2026-12-30T08:00' });
	const o = occurrences([s], '2026-12-29', '2026-12-29')[0];
	expect([pendingOf(s, at('2026-12-30T00:15'))?.date, statusOf(o, s, at('2026-12-30T07:59'))]).toEqual(['2026-12-29', 'due']);
	expect([pendingOf(s, at('2026-12-30T08:00')), statusOf(o, s, at('2026-12-30T08:00'))]).toEqual([null, 'missed']);
});
