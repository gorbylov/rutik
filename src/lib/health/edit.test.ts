import { expect, test } from 'vitest';
import { bookVisit, deleteFrom, editSeries, movedRec, ruleKept, sameRule, shiftNext, shiftOffer, thisAllowed } from './edit';
import { findOccurrence, occurrences, seriesDates } from './recurrence';
import { pendingOf } from './status';
import { at, dose, rec, series } from './testkit';
import type { Override, Series, SeriesInput } from './types';

const now = at('2026-12-30T09:00');
const input = (s: Series, p: Partial<SeriesInput> = {}): SeriesInput => ({ kind: s.kind, title: s.title, note: s.note, start: s.start, times: s.times, rec: s.rec, notify: s.notify, ...p });
const occ = (s: Series, keyDate: string, keyIdx = 0) => findOccurrence(s, { seriesId: s.id, keyDate, keyIdx })!;
const dates = (s: Pick<Series, 'start' | 'rec'>, n = 3) => seriesDates(s, '2030-01-01').slice(0, n);
const course = () => series({ start: '2026-12-28', times: ['08:00', '20:00'], rec: rec({ freq: 'day', end: { type: 'count', count: 7 } }), doses: [dose('2026-12-28'), dose('2026-12-31')] });

test('next: the new series gets only the remaining count and the later doses', () => {
	const s = course(), c = editSeries(s, occ(s, '2026-12-31'), input(s, { start: '2026-12-31', times: ['08:00', '21:30'] }), 'next', now);
	expect(dates(c.update!, 9)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30']);
	expect(dates(c.insert[0], 9)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
	expect([c.update!.doses.length, c.insert[0].doses.length, c.insert[0].times[1]]).toEqual([1, 1, '21:30']);
});
test('next from the first day replaces the series', () => {
	const s = course(), c = editSeries(s, occ(s, '2026-12-28'), input(s, { title: 'Інший' }), 'next', now);
	expect(c).toMatchObject({ update: null, remove: true, insert: [{ title: 'Інший' }] });
	expect(c.insert[0].doses).toHaveLength(2);
});
test('this: one override, the rest stay', () => {
	const s = course(), c = editSeries(s, occ(s, '2026-12-31', 1), input(s, { start: '2027-01-05' }), 'this', now);
	expect(c.update!.overrides).toEqual([{ keyDate: '2026-12-31', keyIdx: 1, cancelled: false, date: '2027-01-05', time: '20:00', title: s.title, booked: false }]);
	expect(c.insert).toEqual([]);
});
test('this refuses a changed rule', () => {
	const s = course();
	expect(() => editSeries(s, occ(s, '2026-12-31'), input(s, { rec: rec({ freq: 'week', weekdays: [3] }) }), 'this', now)).toThrow();
});
test('moving a weekly event to another weekday is not a rule change', () => {
	const s = series({ start: '2026-12-02', rec: rec({ freq: 'week', weekdays: [2], end: { type: 'count', count: 8 } }) }), o = occ(s, '2026-12-30');
	const f = input(s, { start: '2026-12-31', rec: { ...s.rec!, weekdays: [3] } });
	expect(ruleKept(s, o, f)).toBe(true);
	expect(editSeries(s, o, f, 'this', now).update!.overrides).toMatchObject([{ keyDate: '2026-12-30', date: '2026-12-31' }]);
	expect(dates(editSeries(s, o, f, 'next', now).insert[0], 9)).toEqual(['2026-12-31', '2027-01-07', '2027-01-14', '2027-01-21']);
	expect(editSeries(s, o, f, 'all', now).update!.start).toBe('2026-12-03');
	expect(ruleKept(s, o, { ...f, rec: { ...f.rec!, n: 2 } })).toBe(false);
});
test('all: a new step starts from the overdue event, which does not vanish', () => {
	const s = series({ start: '2026-07-26', doses: ['07', '08', '09', '10', '11'].map((m) => dose(`2026-${m}-26`)) });
	const u = editSeries(s, occ(s, '2026-12-26'), input(s, { start: '2026-12-26', rec: rec({ freq: 'month', n: 2 }) }), 'all', now).update!;
	expect(dates(u)).toEqual(['2026-12-26', '2027-02-26', '2027-04-26']);
	expect(pendingOf(u, now)?.date).toBe('2026-12-26');
	expect(u.doses).toHaveLength(5);
	expect(occurrences([u], '2026-07-01', '2026-11-30').every((o) => o.orphan && o.dose)).toBe(true);
});
test('all from a future event keeps the overdue one too', () => {
	const s = series({ start: '2026-11-26', doses: [dose('2026-11-26')] });
	const u = editSeries(s, occ(s, '2027-01-26'), input(s, { start: '2027-01-26', rec: rec({ freq: 'month', n: 2 }) }), 'all', now).update!;
	expect(pendingOf(u, now)?.date).toBe('2026-12-26');
});
test('all: a later end does not move the start; new hours create nothing in the past', () => {
	const s = course();
	expect(editSeries(s, occ(s, '2026-12-30'), input(s, { start: '2026-12-30', rec: rec({ freq: 'day', end: { type: 'count', count: 9 } }) }), 'all', now).update!.start).toBe('2026-12-28');
	const u = editSeries(s, occ(s, '2026-12-30'), input(s, { start: '2026-12-30', times: ['07:00', '20:00'] }), 'all', now).update!;
	expect(occurrences([u], '2026-12-28', '2026-12-29').filter((o) => !o.dose)).toEqual([]);
});
test('delete by scope', () => {
	const s = course();
	expect(deleteFrom(s, occ(s, '2026-12-31', 1), 'this', now).update!.overrides).toMatchObject([{ keyDate: '2026-12-31', keyIdx: 1, cancelled: true }]);
	expect(dates(deleteFrom(s, occ(s, '2026-12-31'), 'next', now).update!, 9)).toHaveLength(3);
	expect(deleteFrom(s, occ(s, '2026-12-28'), 'next', now).remove).toBe(true);
	expect(deleteFrom(s, occ(s, '2026-12-31'), 'all', now).remove).toBe(true);
});
test('bookVisit moves one event', () => {
	const s = series({ kind: 'vaccine', start: '2027-01-09', rec: rec({ freq: 'year' }) });
	expect(bookVisit(s, occ(s, '2027-01-09'), '2027-01-08', '10:00').update!.overrides).toMatchObject([{ date: '2027-01-08', time: '10:00', booked: true }]);
});
test('shift is offered for a late day and moves the following ones', () => {
	const s = series({ start: '2026-11-26', doses: [dose('2026-11-26'), dose('2026-12-26', { givenDate: '2026-12-30' })] }), o = occ(s, '2026-12-26');
	expect(shiftOffer(s, o, '2026-12-30')).toEqual({ planned: '2027-01-26', shifted: '2027-01-30' });
	expect(dates(shiftNext(s, o, '2026-12-30')!.insert[0])).toEqual(['2027-01-30', '2027-02-28', '2027-03-30']);
});
test('shift is not offered on time, daily, with hours, weekly or without a next event', () => {
	const none = (p: Partial<Series>, given = '2026-12-31') => { const s = series({ start: '2026-12-30', ...p }); return shiftOffer(s, occ(s, '2026-12-30'), given); };
	expect(none({}, '2026-12-30')).toBeNull();
	for (const p of [{ rec: rec({ freq: 'day' }) }, { times: ['08:00'] }, { rec: rec({ freq: 'week', weekdays: [2] }) }, { rec: null }] as Partial<Series>[]) expect(none(p)).toBeNull();
});

const over = (keyDate: string, p: Partial<Override> = {}): Override => ({ keyDate, keyIdx: 0, cancelled: false, date: keyDate, time: null, title: '', booked: false, ...p });

test('sameRule compares only what takes effect', () => {
	expect(sameRule(rec({ freq: 'day', weekdays: [1], mode: 'nth' }), rec({ freq: 'day' }))).toBe(true);
	expect(sameRule(rec({ mode: 'nth' }), rec())).toBe(false);
	expect(sameRule(rec(), rec({ end: { type: 'until', date: '2027-01-01' } }))).toBe(false);
	expect(sameRule(null, null)).toBe(true);
	expect(sameRule(rec(), null)).toBe(false);
});
test('movedRec: the only weekday follows the date, an impossible month mode becomes date', () => {
	expect(movedRec(rec({ freq: 'week', weekdays: [2] }), '2026-12-30', '2026-12-31')!.weekdays).toEqual([3]);
	expect(movedRec(rec({ freq: 'week', weekdays: [0, 2] }), '2026-12-30', '2026-12-31')!.weekdays).toEqual([0, 2]);
	expect(movedRec(rec({ mode: 'last' }), '2026-12-30', '2026-12-10')!.mode).toBe('date');
	expect(movedRec(rec({ mode: 'last' }), '2026-12-30', '2026-12-30')!.mode).toBe('last');
	expect(movedRec(null, '2026-12-30', '2026-12-31')).toBeNull();
});
test('next: an earlier pending event stays pending in the old series', () => {
	const s = series({ start: '2026-11-26', doses: [] });
	const c = editSeries(s, occ(s, '2027-01-26'), input(s, { start: '2027-01-28' }), 'next', now);
	expect(pendingOf(c.update!, now)?.keyDate).toBe('2026-12-26');
	expect(c.insert[0]).toMatchObject({ start: '2027-01-28', activeFrom: null, createdAt: '2026-12-30T09:00' });
});
test('next: overrides of kept days stay, later ones are dropped, orphan doses follow their day', () => {
	const s = course();
	s.overrides = [over('2026-12-29', { cancelled: true }), over('2027-01-02', { cancelled: true })];
	s.doses = [dose('2026-12-20'), dose('2027-01-20')];
	const c = editSeries(s, occ(s, '2026-12-31'), input(s, { start: '2026-12-31' }), 'next', now);
	expect(c.update!.overrides).toEqual([s.overrides[0]]);
	expect(c.insert[0].overrides).toEqual([]);
	expect([c.update!.doses, c.insert[0].doses]).toEqual([[s.doses[0]], [s.doses[1]]]);
});
test('from the first day a series with earlier orphan doses is kept', () => {
	const s = course();
	s.doses = [dose('2026-12-20')];
	const c = editSeries(s, occ(s, '2026-12-28'), input(s, { title: 'Інший' }), 'next', now);
	expect([c.remove, c.update!.doses.length, dates(c.update!).length, c.insert[0].doses.length]).toEqual([false, 1, 0, 0]);
	const d = deleteFrom(s, occ(s, '2026-12-28'), 'next', now);
	expect([d.remove, d.update!.doses.length, dates(d.update!).length]).toEqual([false, 1, 0]);
});
test('an already ended series is not prolonged by deleting from an orphan', () => {
	const s = series({ start: '2026-09-30', rec: rec({ end: { type: 'count', count: 2 } }), doses: [dose('2026-12-30')] });
	expect(dates(deleteFrom(s, occ(s, '2026-12-30'), 'next', now).update!, 9)).toEqual(['2026-09-30', '2026-10-30']);
});
test('delete next keeps the doses of the removed days', () => {
	const s = course();
	expect(deleteFrom(s, occ(s, '2026-12-30'), 'next', now).update!.doses).toEqual(s.doses);
});
test('a series without repetition is always edited and deleted as a whole', () => {
	const s = series({ start: '2027-01-09', rec: null, overrides: [over('2027-01-09', { date: '2027-01-08', time: '10:00', booked: true })] });
	const o = occ(s, '2027-01-09');
	const u = editSeries(s, o, input(s, { start: '2027-01-10' }), 'this', now).update!;
	expect([u.start, u.overrides, u.activeFrom]).toEqual(['2027-01-10', [], null]);
	const past = editSeries(s, o, input(s, { start: '2026-12-20' }), 'all', now).update!;
	expect(pendingOf(past, now)?.date).toBe('2026-12-20');
	const renamed = editSeries(s, o, input(s, { start: '2027-01-10', title: 'Сказ' }), 'all', now).update!;
	expect([renamed.start, occurrences([renamed], '2027-01-01', '2027-01-31')[0].date]).toEqual(['2027-01-10', '2027-01-10']);
	expect(deleteFrom(s, o, 'this', now).remove).toBe(true);
});
test('all: a new title reaches a booked visit, which keeps its date', () => {
	const s = series({ kind: 'vaccine', start: '2027-01-09', rec: rec({ freq: 'year' }) });
	const booked = bookVisit(s, occ(s, '2027-01-09'), '2027-01-08', '10:00').update!;
	const u = editSeries(booked, occ(booked, '2027-01-09'), input(booked, { start: '2027-01-08', title: 'Сказ' }), 'all', now).update!;
	expect(occurrences([u], '2027-01-01', '2027-01-31')).toMatchObject([{ date: '2027-01-08', time: '10:00', booked: true, title: 'Сказ' }]);
});
test('all: a day shift that would break the month rule counts from the opened event', () => {
	// 25 листопада — четверта середа; +5 днів дало б п’яту, якої правило «в N-й день» не має.
	const s = series({ start: '2026-11-25', rec: rec({ mode: 'nth' }), doses: [dose('2026-11-25'), dose('2026-12-23')] });
	const u = editSeries(s, occ(s, '2027-01-27'), input(s, { start: '2027-02-01' }), 'all', now).update!;
	expect(u.start).toBe('2027-02-01');
	const long = series({ start: '2027-02-10', rec: rec() });
	const moved = editSeries(long, occ(long, '2027-12-10'), input(long, { start: '2028-01-10' }), 'all', now).update!;
	expect(dates(moved, 1)).toEqual(['2028-01-10']);
});
test('shift keeps the remaining count, the old series ends and the input is untouched', () => {
	const s = series({ start: '2026-11-26', rec: rec({ end: { type: 'count', count: 4 } }), doses: [dose('2026-12-26', { givenDate: '2026-12-30' })] });
	const copy = structuredClone(s);
	const c = shiftNext(s, occ(s, '2026-12-26'), '2026-12-30')!;
	expect(dates(c.update!, 9)).toEqual(['2026-11-26', '2026-12-26']);
	expect(dates(c.insert[0], 9)).toEqual(['2027-01-30', '2027-02-28']);
	expect([c.update!.doses.length, c.insert[0].doses.length]).toEqual([1, 0]);
	editSeries(s, occ(s, '2027-01-26'), input(s, { start: '2027-01-27' }), 'all', now);
	editSeries(s, occ(s, '2027-01-26'), input(s, { start: '2027-01-27' }), 'this', now);
	deleteFrom(s, occ(s, '2027-01-26'), 'next', now);
	expect(s).toEqual(copy);
});
test('shift is not offered past the end of the rule', () => {
	const s = series({ start: '2026-11-26', rec: rec({ end: { type: 'until', date: '2027-01-26' } }) });
	expect(shiftOffer(s, occ(s, '2026-12-26'), '2026-12-30')).toBeNull();
	expect(shiftNext(s, occ(s, '2026-12-26'), '2026-12-30')).toBeNull();
});

// Щосереди: 9-го дано, 16-те пропущене, 23-тє чекає, 30-те попереду.
const tuesday = at('2026-12-29T09:00');
const weekly = (p: Partial<Series> = {}) => series({ start: '2026-12-09', rec: rec({ freq: 'week', weekdays: [2] }), doses: [dose('2026-12-09')], ...p });
const oldAfter = (s: Series, keyDate: string, now = tuesday) => [
	editSeries(s, occ(s, keyDate), input(s, { start: keyDate }), 'next', now).update!,
	deleteFrom(s, occ(s, keyDate), 'next', now).update!
];

test('a split does not wake an older missed event', () => {
	for (const u of oldAfter(weekly(), '2026-12-23')) {
		expect([u.activeFrom, pendingOf(u, tuesday)]).toEqual(['2026-12-23', null]);
		expect(u.doses).toHaveLength(1);
	}
});
test('a split keeps the event that really was pending', () => {
	for (const u of oldAfter(weekly(), '2026-12-30')) {
		expect([u.activeFrom, pendingOf(u, tuesday)?.date]).toEqual([null, '2026-12-23']);
	}
});
test('a split that takes away a dose recorded early does not wake the covered event', () => {
	const s = weekly({ doses: [dose('2026-12-30', { givenDate: '2026-12-28' })] });
	expect(pendingOf(s, tuesday)).toBeNull();
	expect(pendingOf(editSeries(s, occ(s, '2026-12-30'), input(s, { start: '2026-12-30' }), 'next', tuesday).update!, tuesday)).toBeNull();
	// Видалення лишає запис у старій серії, тож 23-тє й далі покрите.
	expect(pendingOf(deleteFrom(s, occ(s, '2026-12-30'), 'next', tuesday).update!, tuesday)).toBeNull();
});
test('next with an earlier date ends the old series before it', () => {
	const s = course();
	s.doses = [dose('2026-12-28'), dose('2026-12-30'), dose('2026-12-31')];
	const c = editSeries(s, occ(s, '2026-12-31'), input(s, { start: '2026-12-29' }), 'next', now);
	expect(dates(c.update!, 9)).toEqual(['2026-12-28']);
	expect(dates(c.insert[0], 9)).toEqual(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
	expect(c.update!.doses).toEqual(s.doses.slice(0, 2));
	expect(c.insert[0].doses).toEqual([s.doses[2]]);
	const first = editSeries(s, occ(s, '2026-12-31'), input(s, { start: '2026-12-27' }), 'next', now);
	expect([first.remove, first.update!.doses.length, dates(first.update!).length]).toEqual([false, 2, 0]);
});

test.each<[string[], string[], number[], number[]]>([
	[['08:00', '20:00'], ['06:00', '08:00', '20:00'], [0, 1], [1, 2]],
	[['08:00', '20:00'], ['20:00', '21:00'], [0, 1], [1, 0]],
	[['08:00', '14:00', '20:00'], ['08:00', '20:00'], [0, 1, 2], [0, 2, 1]],
	[[], ['08:00', '20:00'], [0], [0]],
	[['08:00', '20:00'], [], [0, 1], [0, 1]]
])('doses keep their hour: %j → %j', (before, after, had, has) => {
	const day = '2026-12-31';
	const s = series({ start: day, times: before, rec: rec({ freq: 'day' }), doses: had.map((keyIdx) => dose(day, { keyIdx })) });
	const f = input(s, { times: after });
	const u = editSeries(s, occ(s, day), f, 'all', now).update!;
	const next = editSeries(s, occ(s, day), f, 'next', now).insert[0];
	expect(u.doses.map((d) => d.keyIdx)).toEqual(has);
	expect(next.doses.map((d) => d.keyIdx)).toEqual(has);
});

// Година цієї події — 20:00 → у формі відкривають s.times із її власною годиною.
const two = () => series({ start: '2026-12-31', times: ['08:00', '20:00'], rec: rec({ freq: 'day' }) });
const thisTime = (s: Series, o: ReturnType<typeof occ>, times: string[]) =>
	editSeries(s, o, input(s, { start: o.date, times }), 'this', now).update!.overrides.at(-1)!.time;

test('this takes the hour that was changed, not the sorted index', () => {
	const s = two(), o = occ(s, '2026-12-31', 0);
	expect(thisTime(s, o, ['20:00', '21:00'])).toBe('21:00');
	expect(thisTime(s, o, ['08:00', '20:00'])).toBe('08:00');
	expect(thisTime(s, o, ['20:00'])).toBeNull();
	const moved = { ...s, overrides: [over('2026-12-31', { time: '09:00' })] };
	expect(thisTime(moved, occ(moved, '2026-12-31', 0), ['09:00', '20:00'])).toBe('09:00');
	expect(thisTime(moved, occ(moved, '2026-12-31', 0), ['10:00', '20:00'])).toBe('10:00');
	const allDay = series({ start: '2026-12-31' });
	expect(thisTime(allDay, occ(allDay, '2026-12-31'), ['10:00'])).toBe('10:00');
});
test.each<Partial<SeriesInput>>([
	{ kind: 'vaccine' }, { note: 'інше' }, { notify: [1440] },
	{ times: ['08:00', '21:00'] }, { times: ['07:00', '21:00'] }, { times: ['08:00'] }, { times: ['06:00', '08:00', '20:00'] },
	{ rec: rec({ freq: 'week', weekdays: [3] }) }
])('this is not offered for %j', (patch) => {
	const s = two(), o = occ(s, '2026-12-31', 0), f = input(s, patch);
	expect(thisAllowed(s, o, f)).toBe(false);
	expect(() => editSeries(s, o, f, 'this', now)).toThrow();
});
test('this is offered for a new title and date', () => {
	const s = two();
	expect(thisAllowed(s, occ(s, '2026-12-31', 0), input(s, { title: 'Інший', start: '2027-01-02' }))).toBe(true);
});
