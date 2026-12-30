import { expect, test } from 'vitest';
import { bookVisit, type Change, deleteFrom, editSeries, movedRec, openedForm, ruleKept, sameRule, shiftNext, shiftOffer, thisAllowed } from './edit';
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
	expect(editSeries(s, o, f, 'this', now).update!.overrides).toContainEqual(expect.objectContaining({ keyDate: '2026-12-30', date: '2026-12-31' }));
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
	// З першого дня: записи лишаються самі, без днів; порожня серія видаляється.
	const first = deleteFrom(s, occ(s, '2026-12-28'), 'next', now);
	expect([first.remove, first.update!.doses, dates(first.update!)]).toEqual([false, s.doses, []]);
	expect(deleteFrom({ ...s, doses: [] }, occ(s, '2026-12-28'), 'next', now).remove).toBe(true);
	expect(deleteFrom(s, occ(s, '2026-12-31'), 'all', now).remove).toBe(true);
});
test('bookVisit moves one event', () => {
	const s = series({ kind: 'vaccine', start: '2027-01-09', rec: rec({ freq: 'year' }) });
	expect(bookVisit(s, occ(s, '2027-01-09'), '2027-01-08', '10:00', now).update!.overrides).toMatchObject([{ date: '2027-01-08', time: '10:00', booked: true }]);
});
test('shift is offered for a late day and moves the following ones', () => {
	const s = series({ start: '2026-11-26', doses: [dose('2026-11-26'), dose('2026-12-26', { givenDate: '2026-12-30' })] }), o = occ(s, '2026-12-26');
	expect(shiftOffer(s, o, '2026-12-30')).toEqual({ planned: '2027-01-26', shifted: '2027-01-30' });
	expect(dates(shiftNext(s, o, '2026-12-30', now)!.insert[0])).toEqual(['2027-01-30', '2027-02-28', '2027-03-30']);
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
test('movedRec: the weekday of the old date follows the date, an impossible month mode becomes date', () => {
	expect(movedRec(rec({ freq: 'week', weekdays: [2] }), '2026-12-30', '2026-12-31')!.weekdays).toEqual([3]);
	expect(movedRec(rec({ freq: 'week', weekdays: [0, 2] }), '2026-12-30', '2026-12-31')!.weekdays).toEqual([0, 3]);
	expect(movedRec(rec({ freq: 'week', weekdays: [0, 2] }), '2026-12-30', '2027-01-04')!.weekdays).toEqual([0]);
	expect(movedRec(rec({ freq: 'week', weekdays: [0, 2] }), '2026-12-29', '2026-12-31')!.weekdays).toEqual([0, 2]);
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
test('next: overrides and orphan doses follow their day', () => {
	const s = course();
	s.overrides = [over('2026-12-29', { cancelled: true }), over('2027-01-02', { cancelled: true })];
	s.doses = [dose('2026-12-20'), dose('2027-01-20')];
	const c = editSeries(s, occ(s, '2026-12-31'), input(s, { start: '2026-12-31' }), 'next', now);
	expect(c.update!.overrides).toEqual([s.overrides[0]]);
	expect(c.insert[0].overrides).toEqual([s.overrides[1]]);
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
	const u = editSeries(s, o, { ...openedForm(s, o), start: '2027-01-10' }, 'this', now).update!;
	expect([u.start, u.activeFrom]).toEqual(['2027-01-10', null]);
	// Людина змінила дату, а не годину візиту.
	expect(occurrences([u], '2027-01-01', '2027-01-31')).toMatchObject([{ date: '2027-01-10', time: '10:00', booked: true }]);
	const past = editSeries(s, o, input(s, { start: '2026-12-20' }), 'all', now).update!;
	expect(pendingOf(past, now)?.date).toBe('2026-12-20');
	const renamed = editSeries(s, o, input(s, { start: '2027-01-10', title: 'Сказ' }), 'all', now).update!;
	expect([renamed.start, occurrences([renamed], '2027-01-01', '2027-01-31')[0].date]).toEqual(['2027-01-10', '2027-01-10']);
	expect(deleteFrom(s, o, 'this', now).remove).toBe(true);
});
test('all: a new title reaches a booked visit, which keeps its date', () => {
	const s = series({ kind: 'vaccine', start: '2027-01-09', rec: rec({ freq: 'year' }) });
	const booked = bookVisit(s, occ(s, '2027-01-09'), '2027-01-08', '10:00', now).update!;
	const u = editSeries(booked, occ(booked, '2027-01-09'), { ...openedForm(booked, occ(booked, '2027-01-09')), title: 'Сказ' }, 'all', now).update!;
	expect(occurrences([u], '2027-01-01', '2027-01-31')).toMatchObject([{ date: '2027-01-08', time: '10:00', booked: true, title: 'Сказ' }]);
});
test('all: a month shift keeps every event, the number of times and the day of the month', () => {
	// Зсув на дні дав би п’яту середу; відлік іде місяцями назад від нової дати.
	const s = series({ start: '2026-11-25', rec: rec({ mode: 'nth' }), doses: [dose('2026-11-25'), dose('2026-12-23')] });
	const u = editSeries(s, occ(s, '2027-01-27'), input(s, { start: '2027-02-01' }), 'all', now).update!;
	expect(dates(u)).toEqual(['2026-12-07', '2027-01-04', '2027-02-01']);
	// 23 грудня дано: його новий день, 4 січня, дози не просить.
	expect(occurrences([u], '2026-12-30', '2027-02-28').map((o) => o.date)).toEqual(['2027-02-01']);
	const long = series({ start: '2027-02-10', rec: rec({ end: { type: 'count', count: 12 } }) });
	const moved = editSeries(long, occ(long, '2027-12-10'), input(long, { start: '2027-12-31' }), 'all', now).update!;
	const shown = occurrences([moved], '2027-01-01', '2029-01-01').map((o) => o.date);
	expect([shown.length, shown[0], shown[1], shown[10]]).toEqual([12, '2027-02-28', '2027-03-31', '2027-12-31']);
});
test('shift keeps the remaining count, the old series ends and the input is untouched', () => {
	const s = series({ start: '2026-11-26', rec: rec({ end: { type: 'count', count: 4 } }), doses: [dose('2026-12-26', { givenDate: '2026-12-30' })] });
	const copy = structuredClone(s);
	const c = shiftNext(s, occ(s, '2026-12-26'), '2026-12-30', now)!;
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
	expect(shiftNext(s, occ(s, '2026-12-26'), '2026-12-30', now)).toBeNull();
});

// Щосереди: 9-го дано, 16-те пропущене, 23-тє чекає, 30-те попереду.
const tuesday = at('2026-12-29T09:00');
const weekly = (p: Partial<Series> = {}) => series({ start: '2026-12-09', rec: rec({ freq: 'week', weekdays: [2] }), doses: [dose('2026-12-09')], ...p });
const oldAfter = (s: Series, keyDate: string, now = tuesday) => [
	editSeries(s, occ(s, keyDate), input(s, { start: keyDate }), 'next', now).update!,
	deleteFrom(s, occ(s, keyDate), 'next', now).update!
];

test('a split does not wake an older missed event', () => {
	const [split, deleted] = oldAfter(weekly(), '2026-12-23');
	// Після «ця й наступні» стара серія вже не просить, тож ховати в ній нічого; після видалення пропущене гаситься.
	expect([split.continuedAt, split.activeFrom, pendingOf(split, tuesday)]).toEqual(['2026-12-23T00:00', null, null]);
	expect([deleted.continuedAt, deleted.activeFrom, pendingOf(deleted, tuesday)]).toEqual([null, '2026-12-16', null]);
	for (const u of [split, deleted]) expect(u.doses).toHaveLength(1);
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
	// Запис відкритої події переходить на її нову дату.
	expect(c.insert[0].doses).toEqual([{ ...s.doses[2], keyDate: '2026-12-29' }]);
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

// ——— Сценарії рецензії: точні дати ———

const upcoming = (list: Pick<Series, 'id'>[] | Series[], from = '2026-12-30', to = '2027-03-31') => occurrences(list as Series[], from, to).filter((o) => !o.dose).map((o) => o.date);
const result = (c: Change): Series[] => [...(c.update ? [c.update] : []), ...c.insert.map((x, i) => ({ ...x, id: 10 + i }))];
const asks = (c: Change, at = now) => result(c).flatMap((s) => pendingOf(s, at)?.date ?? []);
const given = (...days: string[]) => days.map((d) => dose(d));
/** Зміна через форму, відкриту на події. */
const edit = (s: Series, o: ReturnType<typeof occ>, patch: Partial<SeriesInput>, scope: 'this' | 'next' | 'all', at = now) => {
	const f = openedForm(s, o);
	const start = patch.start ?? f.start;
	return editSeries(s, o, { ...f, rec: movedRec(f.rec, f.start, start), ...patch }, scope, at);
};

test('openedForm shows the date and hour of the event itself', () => {
	const s = series({ start: '2026-12-28', times: ['08:00', '20:00'], rec: rec({ freq: 'day' }) });
	const form = (p: Partial<Override>) => {
		const x = { ...s, overrides: [over('2026-12-30', { keyIdx: 1, ...p })] };
		const { start, times } = openedForm(x, occ(x, '2026-12-30', 1));
		return [start, ...times];
	};
	expect(form({ time: '21:30' })).toEqual(['2026-12-30', '08:00', '21:30']);
	expect(form({ time: '07:00', date: '2026-12-31' })).toEqual(['2026-12-31', '07:00', '08:00']);
	expect(form({ time: null })).toEqual(['2026-12-30', '08:00']);
	expect(form({ time: '08:00' })).toEqual(['2026-12-30', '08:00']);
	const visit = series({ start: '2027-01-09', rec: null, overrides: [over('2027-01-09', { time: '10:00' })] });
	expect(openedForm(visit, occ(visit, '2027-01-09')).times).toEqual(['10:00']);
});
test('C2: the dose of a moved given event follows it', () => {
	const s = series({ start: '2026-12-29', rec: null, doses: [dose('2026-12-29', { note: 'Клініка' })] });
	const c = edit(s, occ(s, '2026-12-29'), { start: '2026-12-28' }, 'all');
	expect([c.update!.start, asks(c)]).toEqual(['2026-12-28', []]);
	expect(c.update!.doses).toEqual([{ ...s.doses[0], keyDate: '2026-12-28' }]);
	const m = series({ start: '2026-11-26', doses: given('2026-11-26', '2026-12-26') });
	for (const scope of ['all', 'next'] as const) {
		const moved = edit(m, occ(m, '2026-12-26'), { start: '2026-12-28' }, scope);
		expect(asks(moved)).toEqual([]);
		expect(upcoming(result(moved))[0]).toBe('2027-01-28');
	}
});
test('I1: all keeps an overdue event that had been moved later', () => {
	const s = series({ start: '2026-10-20', overrides: [over('2026-12-20', { date: '2026-12-28' })], doses: given('2026-10-20', '2026-11-20') });
	const o = occ(s, '2026-12-20');
	expect(asks(edit(s, o, { times: ['08:00'] }, 'all'))).toEqual(['2026-12-28']);
	expect(asks(edit(s, o, { rec: rec({ end: { type: 'count', count: 9 } }) }, 'all'))).toEqual(['2026-12-28']);
	expect(asks(edit(s, o, { rec: rec({ n: 2 }) }, 'all'))).toEqual(['2026-12-28']);
});
test('I2: a change of one event does not wake an older one', () => {
	const s = weekly(), o = occ(s, '2026-12-23');
	expect(asks(deleteFrom(s, o, 'this', tuesday), tuesday)).toEqual([]);
	expect(asks(edit(s, o, { start: '2027-01-02' }, 'this', tuesday), tuesday)).toEqual([]);
	const v = series({ kind: 'vaccine', start: '2024-12-20', rec: rec({ freq: 'year' }), doses: given('2024-12-20') });
	const c = bookVisit(v, occ(v, '2026-12-20'), '2027-01-05', '10:00', now);
	expect([asks(c), upcoming(result(c))]).toEqual([[], ['2027-01-05']]);
	expect(asks(c, at('2027-01-05T10:00'))).toEqual(['2027-01-05']);
});
test.each([[['08:00']], [['09:00']], [[]]])('I3: hours %j after the evening dose do not ask for the missed morning one', (times) => {
	const s = series({ start: '2026-12-28', times: ['08:00', '20:00'], rec: rec({ freq: 'day' }), doses: [dose('2026-12-30', { keyIdx: 1 })] });
	const late = at('2026-12-30T21:00');
	for (const scope of ['all', 'next'] as const) {
		for (const o of [occ(s, '2026-12-30', 0), occ(s, '2026-12-30', 1), occ(s, '2026-12-31', 0)]) {
			const c = editSeries(s, o, { ...openedForm(s, o), times }, scope, late);
			expect(asks(c, late)).toEqual([]);
			expect(upcoming(result(c), '2026-12-31', '2027-01-01')).toEqual(['2026-12-31', '2027-01-01']);
		}
	}
});
test('I4: moving dates does not ask again right after a dose', () => {
	const m = series({ start: '2026-10-26', doses: given('2026-10-26', '2026-11-26', '2026-12-26') });
	for (const start of ['2027-01-30', '2027-01-31']) {
		const c = edit(m, occ(m, '2027-01-26'), { start }, 'all');
		expect([asks(c), upcoming(result(c), '2026-12-30', '2027-02-10')]).toEqual([[], [start]]);
	}
	const w = weekly({ doses: given('2026-12-09', '2026-12-16', '2026-12-23') });
	const c = edit(w, occ(w, '2026-12-16'), { start: '2026-12-17' }, 'next', tuesday);
	expect([asks(c, tuesday), upcoming(result(c))[0]]).toEqual([[], '2026-12-31']);
});
test('I5: one weekday of several moves with its event', () => {
	const s = series({ start: '2026-12-07', rec: rec({ freq: 'week', weekdays: [0, 2] }), doses: given('2026-12-07', '2026-12-28') });
	const o = occ(s, '2026-12-30');
	const all = edit(s, o, { start: '2026-12-31' }, 'all');
	expect([all.update!.start, all.update!.rec!.weekdays]).toEqual(['2026-12-07', [0, 3]]);
	expect(all.update!.doses).toEqual(s.doses);
	const next = edit(s, o, { start: '2026-12-31' }, 'next');
	for (const c of [all, next]) expect(upcoming(result(c), '2026-12-30', '2027-01-08')).toEqual(['2026-12-31', '2027-01-04', '2027-01-07']);
});
test('I6: next from a short month keeps the day of the month', () => {
	const s = series({ start: '2026-08-31', rec: rec({ end: { type: 'count', count: 9 } }) });
	const c = edit(s, occ(s, '2027-02-28'), { note: 'інше' }, 'next');
	expect(c.insert[0]).toMatchObject({ start: '2026-08-31', activeFrom: '2027-02-28' });
	expect(occurrences([{ ...c.insert[0], id: 10 }], '2026-01-01', '2028-01-01').map((o) => o.date)).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']);
	// Повторна правка нової серії не відкриває днів, що лишилися в старій.
	const tail = { ...c.insert[0], id: 10 };
	const again = edit(tail, occ(tail, '2027-03-31'), { start: '2027-03-30' }, 'all').update!;
	expect(upcoming([again], '2026-01-01', '2028-01-01')).toEqual(['2027-02-28', '2027-03-30', '2027-04-30']);
	const leap = series({ start: '2024-02-29', rec: rec({ freq: 'year' }) });
	const y = edit(leap, occ(leap, '2027-02-28'), { note: 'інше' }, 'next');
	expect(upcoming(result(y), '2027-01-01', '2028-12-31')).toEqual(['2027-02-28', '2028-02-29']);
	const n2 = edit(s, occ(s, '2027-02-28'), { rec: rec({ n: 2 }) }, 'next');
	expect(upcoming([{ ...n2.insert[0], id: 10 }], '2026-01-01', '2027-07-01')).toEqual(['2027-02-28', '2027-04-30', '2027-06-30']);
});
test('I7: delete next from the first day keeps the records', () => {
	const s = weekly({ doses: given('2026-12-09', '2026-12-16') });
	const c = deleteFrom(s, occ(s, '2026-12-09'), 'next', tuesday);
	expect([c.remove, c.update!.doses, upcoming(result(c), '2026-01-01', '2028-01-01')]).toEqual([false, s.doses, []]);
});
test('all: an own hour changed in the form becomes the hour of the series', () => {
	const s = { ...two(), overrides: [over('2026-12-31', { keyIdx: 1, time: '21:30' }), over('2027-01-02', { keyIdx: 1, time: '20:00', date: '2027-01-03' })] };
	const u = edit(s, occ(s, '2026-12-31', 1), { times: ['08:00', '22:00'] }, 'all').update!;
	expect(u.times).toEqual(['08:00', '22:00']);
	expect(occurrences([u], '2026-12-31', '2027-01-03').map((o) => o.time)).toEqual(['08:00', '22:00', '08:00', '22:00', '08:00', '08:00', '22:00', '22:00']);
	// Змінено іншу годину: своя лишається своєю, вечірня година серії не міняється.
	const other = edit(s, occ(s, '2026-12-31', 1), { times: ['09:00', '21:30'] }, 'all').update!;
	expect([other.times, occ(other, '2026-12-31', 1).time]).toEqual([['09:00', '20:00'], '21:30']);
});
test('records never share a key: a dose moved onto a given day keeps both', () => {
	const s = weekly({ doses: given('2026-12-09', '2026-12-16', '2026-12-23') });
	const u = edit(s, occ(s, '2026-12-23'), { start: '2026-12-16' }, 'all', tuesday).update!;
	expect(u.doses.map((d) => [d.givenDate, d.keyDate, d.keyIdx])).toEqual([['2026-12-09', '2026-12-09', 0], ['2026-12-16', '2026-12-16', 1], ['2026-12-23', '2026-12-16', 0]]);
});
test('a dose recorded ahead moves with its event', () => {
	const s = weekly({ doses: [...given('2026-12-09', '2026-12-16', '2026-12-23'), dose('2026-12-30', { givenDate: '2026-12-29' })] });
	const u = edit(s, occ(s, '2027-01-06'), { start: '2027-01-07' }, 'all', tuesday).update!;
	expect(u.doses.at(-1)).toEqual({ ...s.doses.at(-1)!, keyDate: '2026-12-31' });
	expect(upcoming([u], '2026-12-29', '2027-01-15')).toEqual(['2027-01-07', '2027-01-14']);
});
test('shift is not offered when a later event has already been given', () => {
	const s = series({ start: '2026-10-09', doses: given('2026-10-09', '2026-11-09', '2026-12-09') });
	expect(shiftOffer(s, occ(s, '2026-11-09'), '2026-11-12')).toBeNull();
});

// ——— Серія, яку продовжує інша ———

/** Хто просить у цю мить: [стара, нова]. */
const both = (c: Change, moment: string) => result(c).map((s) => pendingOf(s, at(moment))?.date ?? null);

test('next: the overdue event waits until the new series starts, then only the new one asks', () => {
	const s = weekly(), c = edit(s, occ(s, '2026-12-30'), { note: 'інше' }, 'next', tuesday);
	expect([c.update!.continuedAt, c.insert[0].continuedAt]).toEqual(['2026-12-30T00:00', null]);
	expect([both(c, '2026-12-29T23:59'), both(c, '2026-12-30T00:00')]).toEqual([['2026-12-23', null], [null, '2026-12-30']]);
});
test('next: the evening dose can still be recorded after midnight', () => {
	const s = series({ start: '2026-12-28', times: ['22:30'], rec: rec({ freq: 'day' }), doses: given('2026-12-28') });
	const c = edit(s, occ(s, '2026-12-30'), { times: ['08:00'] }, 'next', tuesday);
	expect(c.update!.continuedAt).toBe('2026-12-30T08:00');
	expect([both(c, '2026-12-30T00:15'), both(c, '2026-12-30T08:00')]).toEqual([['2026-12-29', null], [null, '2026-12-30']]);
});
test('next: a booked first event takes over at its real date and hour', () => {
	const s = weekly({ overrides: [over('2026-12-30', { date: '2027-01-02', time: '10:00', booked: true })] });
	expect(edit(s, occ(s, '2026-12-30'), { note: 'інше' }, 'next', tuesday).update!.continuedAt).toBe('2027-01-02T10:00');
});
test('next: an overdue event moved past the given opened one keeps waiting', () => {
	const s = weekly({ doses: given('2026-12-09', '2026-12-23'), overrides: [over('2026-12-16', { date: '2026-12-28' })] });
	const c = edit(s, occ(s, '2026-12-23'), { note: 'інше' }, 'next', tuesday);
	expect(c.update!.continuedAt).toBe('2026-12-30T00:00');
	expect([both(c, '2026-12-29T09:00'), both(c, '2026-12-30T09:00')]).toEqual([['2026-12-28', null], [null, '2026-12-30']]);
});
test('shiftNext and a second split hand over in turn; delete does not', () => {
	const s = series({ start: '2026-11-26', doses: [dose('2026-12-26', { givenDate: '2026-12-30' })] });
	const c = shiftNext(s, occ(s, '2026-12-26'), '2026-12-30', now)!;
	expect([c.update!.continuedAt, c.insert[0].continuedAt]).toEqual(['2027-01-30T00:00', null]);
	const w = weekly(), first = edit(w, occ(w, '2027-01-20'), { note: 'інше' }, 'next', tuesday).update!;
	const second = edit(first, occ(first, '2027-01-06'), { note: 'ще інше' }, 'next', tuesday);
	expect([second.update!.continuedAt, second.insert[0].continuedAt]).toEqual(['2027-01-06T00:00', '2027-01-20T00:00']);
	expect(deleteFrom(w, occ(w, '2026-12-30'), 'next', tuesday).update!.continuedAt).toBeNull();
	expect(deleteFrom(first, occ(first, '2027-01-06'), 'next', tuesday).update!.continuedAt).toBe('2027-01-20T00:00');
});
test('all on a continued series does not enter the days of the next one', () => {
	const w = weekly(), old = edit(w, occ(w, '2027-01-06'), { note: 'інше' }, 'next', tuesday).update!;
	const o = occ(old, '2026-12-30');
	expect(edit(old, o, { note: 'ще інше' }, 'all', tuesday).update).toEqual({ ...old, note: 'ще інше' });
	const u = edit(old, o, { rec: rec({ freq: 'week', weekdays: [2] }) }, 'all', tuesday).update!;
	expect([u.continuedAt, upcoming([u])]).toEqual(['2027-01-06T00:00', ['2026-12-30']]);
	expect(pendingOf(u, tuesday)?.date).toBe('2026-12-23');
	// Зсув на два тижні: прострочена чекає далі до того самого моменту.
	const later = edit(old, occ(old, '2026-12-16'), { start: '2026-12-30' }, 'all', tuesday).update!;
	expect([later.continuedAt, pendingOf(later, tuesday)?.date, pendingOf(later, at('2027-01-06T00:00'))]).toEqual(['2027-01-06T00:00', '2026-12-23', null]);
});
test('the last event of a continued series, moved past the handover by hand, still asks', () => {
	const w = weekly(), old = edit(w, occ(w, '2026-12-30'), { note: 'інше' }, 'next', tuesday).update!;
	const o = occ(old, '2026-12-23');
	for (const c of [bookVisit(old, o, '2027-01-02', '10:00', tuesday), edit(old, o, { start: '2027-01-02' }, 'this', tuesday), edit(old, o, { start: '2027-01-02', rec: rec({ freq: 'week', weekdays: [5] }) }, 'all', tuesday)]) {
		expect([asks(c, tuesday), asks(c, at('2027-01-01T09:00')), asks(c, at('2027-01-02T10:00'))]).toEqual([[], [], ['2027-01-02']]);
	}
	// Інша подія старої серії ще попереду: графіки не мають просити разом, тож момент лишається.
	const planned = edit(w, occ(w, '2027-01-06'), { note: 'інше' }, 'next', tuesday).update!;
	expect(bookVisit(planned, occ(planned, '2026-12-23'), '2027-01-08', '10:00', tuesday).update!.continuedAt).toBe('2027-01-06T00:00');
});

// ——— Винятки подій, яких не відкривали ———

const faces = (c: Change, from: string, to: string) => occurrences(result(c), from, to).filter((o) => !o.dose).map((o) => [o.date.slice(5), o.time, o.booked ? 'візит' : ''].filter(Boolean).join(' '));
const evening = (p: Partial<Override>, times = ['08:00', '20:00']) =>
	series({ start: '2026-12-30', times, rec: rec({ freq: 'day' }), overrides: [over('2026-12-31', { keyIdx: times.length - 1, time: '20:00', ...p })] });

test.each(['all', 'next'] as const)('N1, %s: an unopened moved, deleted or booked event survives new hours', (scope) => {
	const run = (s: Series, times: string[]) => faces(edit(s, occ(s, '2026-12-30'), { times }, scope), '2026-12-31', '2026-12-31');
	expect(run(evening({ time: '21:30' }), ['06:00', '08:00', '20:00'])).toEqual(['12-31 06:00', '12-31 08:00', '12-31 21:30']);
	expect(run(evening({ cancelled: true }), ['06:00', '08:00', '20:00'])).toEqual(['12-31 06:00', '12-31 08:00']);
	expect(run(evening({ time: '21:30' }, ['08:00', '14:00', '20:00']), ['08:00', '20:00'])).toEqual(['12-31 08:00', '12-31 21:30']);
	const w = series({ start: '2026-12-30', times: ['20:00'], rec: rec({ freq: 'week', weekdays: [2] }), overrides: [over('2027-01-06', { date: '2027-01-08', time: '10:00', booked: true })] });
	expect(faces(edit(w, occ(w, '2026-12-30'), { times: ['12:00', '20:00'] }, scope), '2027-01-01', '2027-01-10')).toEqual(['01-06 12:00', '01-08 10:00 візит']);
});
test('N1: an unopened moved, deleted or booked event survives a date shift', () => {
	const v = series({ kind: 'vaccine', start: '2026-11-26', overrides: [over('2026-12-26', { date: '2027-01-05', time: '10:00', booked: true })], doses: given('2026-11-26') });
	expect(faces(edit(v, occ(v, '2027-01-26'), { start: '2027-01-28' }, 'all'), '2026-12-01', '2027-02-28')).toEqual(['01-05 10:00 візит', '01-28', '02-28']);
	const w = series({ start: '2027-01-06', rec: rec({ freq: 'week', weekdays: [2] }), overrides: [over('2027-01-13', { date: '2027-01-15', time: '10:00', booked: true }), over('2027-01-20', { cancelled: true })] });
	for (const scope of ['all', 'next'] as const) {
		expect(faces(edit(w, occ(w, '2027-01-06'), { start: '2027-01-07' }, scope), '2027-01-01', '2027-01-31')).toEqual(['01-07', '01-15 10:00 візит', '01-28']);
	}
	// Видалений сьогодні день не повертається завтра.
	const gone = series({ start: '2026-12-23', rec: rec({ freq: 'week', weekdays: [2] }), overrides: [over('2026-12-30', { cancelled: true })], doses: given('2026-12-23') });
	expect(faces(edit(gone, occ(gone, '2027-01-06'), { start: '2027-01-07' }, 'all'), '2026-12-24', '2027-01-10')).toEqual(['01-07']);
});
test.each([[['08:00']], [['07:00']], [['21:00']], [[]]])('N2: the missed morning event left alone with hours %j takes over the waiting', (times) => {
	const day = series({ start: '2026-12-30', times: ['08:00', '20:00'], rec: rec({ freq: 'day' }) });
	const month = series({ start: '2026-12-28', times: ['08:00', '20:00'] });
	for (const [s, key] of [[day, '2026-12-30'], [month, '2026-12-28']] as const) {
		for (const scope of ['all', 'next'] as const) {
			const c = edit(s, occ(s, key), { times }, scope, at('2026-12-30T21:00'));
			expect(asks(c, at('2026-12-30T21:00'))).toEqual([key]);
		}
	}
});
test('an event whose hour is removed does not take the place of a moved or deleted one', () => {
	const s = (p: Partial<Override>) => series({ start: '2026-12-30', times: ['08:00', '20:00'], rec: rec({ freq: 'day' }), overrides: [over('2027-01-02', { time: '08:00', ...p })] });
	const run = (x: Series, scope: 'all' | 'next') => faces(edit(x, occ(x, '2027-01-02', 1), { times: ['08:00'] }, scope), '2027-01-02', '2027-01-03');
	for (const scope of ['all', 'next'] as const) {
		expect(run(s({ time: '10:00', booked: true }), scope)).toEqual(['01-02 10:00 візит', '01-03 08:00']);
		expect(run(s({ cancelled: true }), scope)).toEqual(['01-03 08:00']);
	}
});
test('a weekday moved over the week border leaves the other weekdays in place', () => {
	// Понеділок 4 січня → неділя 3 січня; середа 30 грудня чекає далі як сьогоднішня.
	const s = series({ start: '2026-12-07', rec: rec({ freq: 'week', weekdays: [0, 2] }), doses: given('2026-12-07', '2026-12-28') });
	const c = edit(s, occ(s, '2027-01-04'), { start: '2027-01-03' }, 'all');
	expect([asks(c), upcoming(result(c), '2026-12-30', '2027-01-14')]).toEqual([['2026-12-30'], ['2026-12-30', '2027-01-03', '2027-01-06', '2027-01-10', '2027-01-13']]);
});
test('a new step keeps the date of the overdue event', () => {
	const s = series({ start: '2026-10-26', doses: given('2026-10-26', '2026-11-26') });
	// 26 грудня — субота; нове правило — щопонеділка.
	const c = edit(s, occ(s, '2026-12-26'), { rec: rec({ freq: 'week', weekdays: [0] }) }, 'all');
	expect([asks(c), upcoming(result(c))[0]]).toEqual([['2026-12-26'], '2027-01-04']);
	const other = edit(s, occ(s, '2026-11-26'), { rec: rec({ freq: 'week', weekdays: [0] }) }, 'all');
	expect(asks(other)).toEqual(['2026-12-26']);
});
test.each(['all', 'next'] as const)('R1, %s: a shift moves an unopened changed hour and day with their event', (scope) => {
	const run = (s: Series, start: string, to: string) => faces(edit(s, occ(s, '2026-12-30'), { start }, scope), '2026-12-30', to);
	const s = (p: Partial<Series>) => series({ start: '2026-12-30', times: ['20:00'], rec: rec({ freq: 'day' }), ...p });
	expect(run(s({ overrides: [over('2026-12-31', { time: '21:30' })] }), '2026-12-31', '2027-01-02')).toEqual(['12-31 20:00', '01-01 21:30', '01-02 20:00']);
	expect(run(s({ times: ['08:00', '20:00'], overrides: [over('2026-12-31', { keyIdx: 1, time: '21:30' })] }), '2026-12-31', '2027-01-01')).toEqual(['12-31 08:00', '12-31 20:00', '01-01 08:00', '01-01 21:30']);
	const w = s({ rec: rec({ freq: 'week', weekdays: [2] }), overrides: [over('2027-01-06', { time: '21:30' }), over('2027-01-13', { date: '2027-01-14', time: '20:00' })] });
	expect(run(w, '2027-01-06', '2027-01-27')).toEqual(['01-06 20:00', '01-13 21:30', '01-21 20:00', '01-27 20:00']);
});
test('R2: next from a short month keeps every later event', () => {
	const s = series({ start: '2026-10-31', doses: given('2026-10-31', '2026-11-30') });
	const o = occ(s, '2026-11-30');
	for (const scope of ['all', 'next'] as const) expect(upcoming(result(edit(s, o, { start: '2026-12-02' }, scope)))).toEqual(['2027-01-02', '2027-02-02', '2027-03-02']);
	const counted = series({ start: '2026-10-31', rec: rec({ end: { type: 'count', count: 4 } }), doses: given('2026-10-31', '2026-11-30') });
	expect(upcoming(result(edit(counted, occ(counted, '2026-11-30'), { start: '2026-12-02' }, 'next')), '2026-12-30', '2028-01-01')).toEqual(['2027-01-02', '2027-02-02']);
});
test('R3: a new step keeps the hour of a waiting visit', () => {
	const v = series({ kind: 'vaccine', start: '2026-11-26', overrides: [over('2026-12-26', { date: '2026-12-28', time: '10:00', booked: true })], doses: given('2026-11-26') });
	const c = edit(v, occ(v, '2027-01-26'), { rec: rec({ n: 2 }) }, 'all');
	expect(pendingOf(c.update!, now)).toMatchObject({ date: '2026-12-28', time: '10:00', booked: true });
});
test('S1: a shift back does not bring a second dose onto the day of the waiting event', () => {
	const run = (times: string[], time: string | null, clock: string, p: Partial<Override> = {}, own = false) => {
		const s = series({ start: '2026-12-29', times, rec: rec({ freq: 'day' }), overrides: [over('2026-12-31', { time, ...p })] });
		const move = (from: string, to: string) => faces(edit(s, occ(s, from, p.keyIdx), { start: to }, 'all', at(`2026-12-30T${clock}`)), '2026-12-30', '2026-12-31');
		return own ? move('2026-12-31', '2026-12-30') : move('2027-01-01', '2026-12-31');
	};
	expect(run(['08:00'], '10:00', '09:00')).toEqual(['12-30 08:00', '12-31 08:00']);
	expect(run([], '10:00', '09:00')).toEqual(['12-30', '12-31']);
	expect(run(['20:00'], '21:30', '20:30')).toEqual(['12-30 20:00', '12-31 20:00']);
	// Інша порція сьогодні ще попереду, а візит людина призначила сама.
	expect(run(['08:00', '20:00'], '21:30', '09:00', { keyIdx: 1 })).toEqual(['12-30 08:00', '12-30 21:30', '12-31 08:00', '12-31 20:00']);
	expect(run(['08:00'], '10:00', '09:00', { date: '2026-12-30', booked: true })).toContain('12-30 10:00 візит');
	// Саму завтрашню перенесли на сьогодні: вона заступає ту, що чекала.
	expect(run(['08:00'], '10:00', '09:00', {}, true)).toEqual(['12-30 10:00', '12-31 08:00']);
});
test('S2: a shifted event does not overwrite a booked visit', () => {
	const s = series({ start: '2027-01-06', rec: rec({ freq: 'week', weekdays: [2, 4] }), overrides: [over('2027-01-08', { date: '2027-01-11', time: '10:00', booked: true }), over('2027-01-13', { date: '2027-01-14' })] });
	const o = occ(s, '2027-01-06'), f = openedForm(s, o);
	const c = edit(s, o, { start: '2027-01-08', rec: movedRec(f.rec, f.start, '2027-01-08') }, 'all');
	expect(faces(c, '2027-01-01', '2027-01-16')).toEqual(['01-08', '01-11 10:00 візит', '01-16']);
});
test.each(['all', 'next'] as const)('S3, %s: the first event moves even if the series starts on another weekday', (scope) => {
	const s = series({ start: '2026-12-26', rec: rec({ freq: 'week', n: 2, weekdays: [2] }) });
	expect(upcoming(result(edit(s, occ(s, '2027-01-06'), { start: '2027-01-13' }, scope)), '2026-12-26', '2027-02-01')).toEqual(['2027-01-13', '2027-01-27']);
});
