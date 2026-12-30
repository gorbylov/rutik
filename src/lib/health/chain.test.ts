// Серія після поділу: дві половини просять, рахують і нагадують як одна.
import { describe, expect, test } from 'vitest';
import { linked } from './chain';
import { bookVisit, deleteFrom, editSeries, openedForm, type Scope, shiftNext, shiftOffer } from './edit';
import { setStart } from './form';
import { findOccurrence, occurrences } from './recurrence';
import { dueReminders, givenText } from './reminders';
import { agenda, homeChip, lastDose, nextAfter, pendingOf } from './status';
import { applied, at, dose, rec, series } from './testkit';
import type { Dose, LocalNow, Occurrence, Override, Rec, Series, SeriesInput } from './types';

const occ = (s: Series, keyDate: string, keyIdx = 0) => findOccurrence(s, { seriesId: s.id, keyDate, keyIdx })!;
const by = (list: Series[], id: number) => list.find((s) => s.id === id)!;
const over = (keyDate: string, p: Partial<Override> = {}): Override => ({ keyDate, keyIdx: 0, cancelled: false, date: keyDate, time: null, title: '', booked: false, ...p });
const given = (...days: string[]) => days.map((d) => dose(d));
/** Зміна форми, відкритої на події key серії id. */
function edit(list: Series[], id: number, key: string, patch: (f: SeriesInput) => SeriesInput, scope: Scope, now: LocalNow) {
	const s = by(list, id), o = occ(s, key);
	return applied(list, id, editSeries(s, o, patch(openedForm(s, o)), scope, now));
}
const note = (f: SeriesInput) => ({ ...f, note: `${f.note}+` });
const moveTo = (start: string) => (f: SeriesInput) => setStart(f, start);
const give = (list: Series[], id: number, d: Dose) => linked(list.map((s) => (s.id === id ? { ...s, doses: [...s.doses, d] } : s)));
/** Хто просить у цю мить: [серія, дата]. */
const asks = (list: Series[], t: string) => list.flatMap((s) => pendingOf(s, at(t)) ?? []).map((o) => [o.seriesId, o.date]);
const slack = (list: Series[], t: string) => dueReminders(list, at(t)).map((r) => r.text);

const daily = (p: Partial<Series> = {}) => series({ start: '2026-12-25', rec: rec({ freq: 'day' }), doses: given('2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'), ...p });
const weekly = (p: Partial<Series> = {}) => series({ start: '2026-12-09', rec: rec({ freq: 'week', weekdays: [2] }), doses: given('2026-12-09', '2026-12-16'), ...p });
const noon = at('2026-12-28T12:00');

describe('a) the first event of the new half comes closer', () => {
	const split = (p: Partial<Series> = {}) => edit([daily(p)], 1, '2026-12-31', note, 'next', noon);

	test.each<Scope>(['all', 'next'])('moved to a day of the old half, %s: one request', (scope) => {
		const list = edit(split({ notify: [0, 1440] }), 2, '2026-12-31', moveTo('2026-12-30'), scope, noon);
		expect(asks(list, '2026-12-30T09:00')).toHaveLength(1);
		expect(slack(list, '2026-12-29T09:00').filter((x) => x.includes('завтра'))).toHaveLength(1);
		expect(slack(list, '2026-12-30T09:00').filter((x) => x.includes('сьогодні'))).toHaveLength(1);
		expect(homeChip(list, at('2026-12-30T09:00'))?.text).toBe('💊 Від кліщів: сьогодні');
		expect(agenda(list, noon, null).days.map((d) => [d.date.slice(5), d.rows.length]).slice(0, 5)).toEqual([['12-28', 1], ['12-29', 1], ['12-30', 1], ['12-31', 1], ['01-01', 1]]);
		// Дана 30-го, хоч би в котрій половині, закриває день.
		for (const id of list.map((s) => s.id)) expect(asks(give(list, id, dose('2026-12-30')), '2026-12-30T10:00')).toEqual([]);
	});
	test('a visit booked onto a day of the old half: one request, one dose closes the day', () => {
		const list = split({ kind: 'vaccine' });
		const booked = applied(list, 2, bookVisit(by(list, 2), occ(by(list, 2), '2026-12-31'), '2026-12-30', '10:00', noon));
		expect(asks(booked, '2026-12-30T09:00')).toEqual([[1, '2026-12-30']]);
		expect(asks(booked, '2026-12-30T10:00')).toEqual([[2, '2026-12-30']]);
		expect(homeChip(booked, at('2026-12-30T10:00'))?.key).not.toBeNull();
		expect(asks(give(booked, 1, dose('2026-12-30')), '2026-12-30T10:00')).toEqual([]);
	});
	test('an earlier hour: the new half takes over at that hour', () => {
		const s = daily({ times: ['22:30'], doses: given('2026-12-25', '2026-12-26', '2026-12-27') });
		let list = edit([s], 1, '2026-12-31', (f) => ({ ...f, times: ['12:00'] }), 'next', noon);
		list = edit(list, 2, '2026-12-31', (f) => ({ ...f, times: ['08:00'] }), 'all', noon);
		expect(asks(list, '2026-12-31T07:59')).toEqual([[1, '2026-12-30']]);
		expect(asks(list, '2026-12-31T08:00')).toEqual([[2, '2026-12-31']]);
	});
	test('the new half moved later: the overdue event of the old one keeps waiting', () => {
		const list = edit(edit([weekly()], 1, '2026-12-30', note, 'next', noon), 2, '2026-12-30', moveTo('2027-01-05'), 'all', noon);
		expect([asks(list, '2027-01-04T09:00'), asks(list, '2027-01-05T00:00')]).toEqual([[[1, '2026-12-23']], [[2, '2027-01-05']]]);
	});
});

test('b) a dose given early in the new half closes the overdue event of the old one', () => {
	const list = edit([weekly()], 1, '2026-12-30', note, 'next', at('2026-12-28T10:00'));
	expect(asks(list, '2026-12-28T10:00')).toEqual([[1, '2026-12-23']]);
	const after = give(list, 2, dose('2026-12-30', { givenDate: '2026-12-28' }));
	expect([asks(after, '2026-12-28T10:05'), slack(after, '2026-12-29T09:00')]).toEqual([[], []]);
	expect(homeChip(after, at('2026-12-28T10:05'))?.tone).toBe('done');
});

test('c) the last dose is found through several links', () => {
	const s = series({ start: '2026-11-26', doses: [dose('2026-11-26'), dose('2026-12-26', { givenDate: '2026-12-28' })] });
	let list = applied([s], 1, shiftNext(s, occ(s, '2026-12-26'), '2026-12-28', noon)!);
	expect(lastDose(by(list, 2))?.givenDate).toBe('2026-12-28');
	list = edit(list, 2, '2027-02-28', note, 'next', noon);
	expect(list.map((x) => lastDose(x)?.givenDate)).toEqual(['2026-12-28', '2026-12-28', '2026-12-28']);
});

test('d) an event moved ahead of the split day does not silence the old half', () => {
	const now = at('2026-12-31T10:00');
	let list = edit([series({ start: '2026-12-23', rec: rec({ freq: 'week', weekdays: [2] }), doses: given('2026-12-23', '2026-12-30') })], 1, '2027-01-13', moveTo('2027-01-05'), 'this', now);
	list = edit(list, 1, '2027-01-13', note, 'next', now);
	expect([asks(list, '2027-01-05T09:00'), asks(list, '2027-01-06T09:00')]).toEqual([[[2, '2027-01-05']], [[1, '2027-01-06']]]);
	expect(slack(list, '2027-01-06T09:00')).toEqual(['💊 Від кліщів: сьогодні.']);
	expect(by(list, 1).continuedAt).toBe('2027-01-13T00:00');
});

test('a second split of a continued series whose last event was moved onto the handover day asks once', () => {
	const now = at('2026-12-22T09:00');
	let list = edit([weekly({ notify: [0, 1440] })], 1, '2026-12-30', note, 'next', now);
	list = edit(list, 1, '2026-12-23', moveTo('2026-12-30'), 'this', now);
	list = edit(list, 1, '2026-12-23', note, 'next', now);
	expect(list).toHaveLength(3);
	expect(asks(list, '2026-12-30T09:00')).toHaveLength(1);
	expect([slack(list, '2026-12-29T09:00').length, slack(list, '2026-12-30T09:00').length]).toEqual([1, 1]);
	const keys = [[2, '2026-12-30'], [3, '2026-12-23']] as const;
	for (const [id, key] of keys) expect(asks(give(list, id, dose(key, { givenDate: '2026-12-30' })), '2026-12-30T10:00')).toEqual([]);
});

test('texts and offers of the old half know the new one', () => {
	const list = edit([weekly()], 1, '2026-12-30', note, 'next', at('2026-12-28T10:00'));
	const old = by(give(list, 1, dose('2026-12-23', { givenDate: '2026-12-28' })), 1);
	expect(givenText(old, occ(old, '2026-12-23'), 'Юра', '2026-12-28')).toBe('💊 Від кліщів: дано, Юра. Наступна 30 грудня.');
	expect(nextAfter(old, occ(old, '2026-12-23'))).toMatchObject({ seriesId: 2, keyDate: '2026-12-30' });
	// Наступна подія вже в новій половині: зсувати її зі старої нема як.
	const s = series({ start: '2026-11-26', doses: given('2026-11-26') });
	const two = edit([s], 1, '2027-01-26', note, 'next', noon);
	const late = by(give(two, 1, dose('2026-12-26', { givenDate: '2026-12-28' })), 1);
	expect(shiftOffer(late, occ(late, '2026-12-26'), '2026-12-28')).toBeNull();
});

test('one near vaccine per chain; a covered one is not offered', () => {
	const v = series({ kind: 'vaccine', title: 'Від сказу', start: '2026-12-02', rec: rec({ freq: 'week', weekdays: [2] }), notify: [20160], doses: given('2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23') });
	const list = edit([v], 1, '2027-01-06', note, 'next', noon);
	expect(homeChip([v], noon)?.text).toBe('💉 Від сказу: через 2 дні');
	expect(homeChip(list, noon)?.text).toBe('💉 Від сказу: через 2 дні');
	// 6 січня вже дано наперед, тож 30 грудня нічого записувати до лікаря.
	const early = give(list, 2, dose('2027-01-06', { givenDate: '2026-12-30' }));
	expect(homeChip(early, noon)).toBeNull();
});

describe('deleting the new half', () => {
	const split = () => edit([weekly()], 1, '2026-12-30', note, 'next', noon);
	const remove = (list: Series[], id: number, key: string, now: LocalNow) => applied(list, id, deleteFrom(by(list, id), occ(by(list, id), key), 'all', now));
	test('the old one stays closed at the stored moment', () => {
		const list = remove(split(), 2, '2026-12-30', noon);
		expect(list).toHaveLength(1);
		expect(list[0]).toMatchObject({ continuedBy: null, continuedAt: '2026-12-30T00:00' });
		expect([asks(list, '2026-12-29T09:00'), asks(list, '2026-12-30T00:00')]).toEqual([[[1, '2026-12-23']], []]);
	});
	test('a missed event of the old one does not wake', () => {
		const late = at('2027-01-06T10:00');
		const list = split();
		for (const x of [list, give(list, 2, dose('2027-01-06'))]) expect(asks(remove(x, 2, '2027-01-13', late), '2027-01-06T10:00')).toEqual([]);
	});
});

test('moving the pending event of the new half ahead does not wake the old one', () => {
	const now = at('2026-12-31T10:00');
	const list = edit(edit([weekly()], 1, '2026-12-30', note, 'next', noon), 2, '2026-12-30', moveTo('2027-01-02'), 'this', now);
	expect([asks(list, '2026-12-31T10:00'), asks(list, '2027-01-02T09:00')]).toEqual([[], [[2, '2027-01-02']]]);
});

test('the new half moved over the waiting event of the old one keeps asking for that day', () => {
	const now = at('2026-12-30T10:00');
	const s = daily({ doses: given('2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29') });
	const list = edit(edit([s], 1, '2027-01-02', note, 'next', now), 2, '2027-01-02', moveTo('2026-12-29'), 'all', now);
	expect(asks(list, '2026-12-30T10:00').map(([, date]) => date)).toEqual(['2026-12-30']);
});

test('closing an event moved here from the future does not hide the events before its own day', () => {
	// Подію 6 січня перенесли на 20 грудня, 23 грудня видаляють: 20-те не прокидається, а 30-те лишається.
	const s = weekly({ overrides: [over('2027-01-06', { date: '2026-12-20' })] });
	const now = at('2026-12-23T09:00');
	const whole = applied([s], 1, deleteFrom(s, occ(s, '2026-12-23'), 'this', now));
	const halves = edit([s], 1, '2026-12-30', note, 'next', at('2026-12-19T09:00'));
	const parts = applied(halves, 1, deleteFrom(by(halves, 1), occ(by(halves, 1), '2026-12-23'), 'this', now));
	for (const list of [whole, parts]) expect([asks(list, '2026-12-23T09:00'), asks(list, '2026-12-30T09:00').map(([, date]) => date)]).toEqual([[], ['2026-12-30']]);
});

describe('the new half moved back over the day the old one waits for', () => {
	const today = at('2026-12-28T10:00');
	const every = (n: number, days: string[]) => series({ start: days[0], rec: rec({ freq: 'day', n }), doses: given(...days) });
	const evenDays = every(2, ['2026-12-20', '2026-12-22', '2026-12-24', '2026-12-26']);
	const course = daily({ doses: given('2026-12-25', '2026-12-26', '2026-12-27'), rec: rec({ freq: 'day', end: { type: 'count', count: 6 } }) });
	const twice = series({
		start: '2026-12-20', times: ['08:00', '20:00'], rec: rec({ freq: 'week', weekdays: [6] }),
		doses: [dose('2026-12-20'), dose('2026-12-20', { keyIdx: 1 }), dose('2026-12-27')]
	});
	const split = (s: Series, key: string) => edit([s], 1, key, note, 'next', today);

	test.each<[string, Series, string, string, string, string | null]>([
		['every 2 days', evenDays, '2026-12-30', '2026-12-25', '2026-12-28', null],
		['every 3 days', every(3, ['2026-12-19', '2026-12-22', '2026-12-25']), '2026-12-31', '2026-12-24', '2026-12-28', null],
		['a finite daily course', course, '2026-12-29', '2026-12-19', '2026-12-28', null],
		['weekly, two hours', twice, '2027-01-03', '2026-12-24', '2026-12-27', '20:00']
	])('%s: the due dose is asked for once', (_, s, key, to, date, time) => {
		for (const scope of ['all', 'next'] as const) {
			const list = edit(split(s, key), 2, key, moveTo(to), scope, today);
			const asked = list.flatMap((x) => pendingOf(x, today) ?? []);
			expect(asked.map((o) => [o.date, o.time])).toEqual([[date, time]]);
			expect(list.flatMap((x) => x.doses)).toHaveLength(s.doses.length);
			const [o] = asked;
			const done = give(list, o.seriesId, dose(o.keyDate, { keyIdx: o.keyIdx, givenDate: today.date }));
			expect(asks(done, '2026-12-28T11:00')).toEqual([]);
		}
	});
	test('the old event is kept by an override of the neighbour series', () => {
		const before = split(evenDays, '2026-12-30');
		const c = editSeries(by(before, 2), occ(by(before, 2), '2026-12-30'), moveTo('2026-12-25')(openedForm(by(before, 2), occ(by(before, 2), '2026-12-30'))), 'all', today);
		expect(c.also).toMatchObject([{ id: 1, overrides: [{ keyDate: '2026-12-28', date: '2026-12-28', cancelled: false }] }]);
		const list = applied(before, 2, c);
		expect(slack(list, '2026-12-29T09:00').filter((x) => x.includes('прострочено'))).toEqual([]);
		expect(asks(list, '2026-12-29T09:00')).toEqual([[2, '2026-12-29']]);
	});
	test('the same portion later today stands for the due one', () => {
		const s = weekly({ times: ['08:00'] });
		const now = at('2026-12-23T12:00');
		let list = edit([s], 1, '2026-12-30', (f) => ({ ...f, times: ['22:00'] }), 'next', now);
		list = edit(list, 2, '2026-12-30', moveTo('2026-12-23'), 'all', now);
		expect([asks(list, '2026-12-23T12:00'), asks(list, '2026-12-23T22:00')]).toEqual([[], [[2, '2026-12-23']]]);
	});
});

describe('two events put on one day by hand', () => {
	const hours = (p: Partial<Series>) => daily({ times: ['08:00'], ...p });
	const evening = (f: SeriesInput) => ({ ...moveTo('2026-12-30')(f), times: ['20:00'] });

	test('tomorrow’s pill moved to this evening is asked for although the morning one is given', () => {
		const s = hours({ doses: given('2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30') });
		const list = edit([s], 1, '2026-12-31', evening, 'this', at('2026-12-30T10:00'));
		expect(asks(list, '2026-12-30T19:59')).toEqual([]);
		expect(asks(list, '2026-12-30T20:00')).toEqual([[1, '2026-12-30']]);
		expect(slack(list, '2026-12-30T20:00')).toEqual(['💊 Від кліщів: сьогодні о 20:00.']);
		expect(homeChip(list, at('2026-12-30T20:00'))).toMatchObject({ tone: 'plain', text: '💊 Від кліщів: о 20:00' });
	});
	test('yesterday’s missed pill moved to this evening is asked for too', () => {
		const s = hours({});
		const moved = edit([s], 1, '2026-12-29', evening, 'this', at('2026-12-30T07:00'));
		const list = give(moved, 1, dose('2026-12-30'));
		expect(asks(list, '2026-12-30T20:00')).toEqual([[1, '2026-12-30']]);
		expect(slack(list, '2026-12-30T20:00')).toEqual(['💊 Від кліщів: сьогодні о 20:00.']);
	});
	test('without hours, or in the other half, one dose closes the day', () => {
		const s = daily({ doses: given('2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30') });
		const now = at('2026-12-30T10:00');
		expect(asks(edit([s], 1, '2026-12-31', moveTo('2026-12-30'), 'this', now), '2026-12-30T10:00')).toEqual([]);
		const halves = edit([{ ...s, times: ['08:00'] }], 1, '2026-12-31', note, 'next', now);
		expect(asks(edit(halves, 2, '2026-12-31', evening, 'this', now), '2026-12-30T20:00')).toEqual([]);
	});
});

test('linked: the order of a chain, single series and broken links', () => {
	const chain = linked([series({ id: 3 }), series({ id: 1, continuedBy: 2 }), series({ id: 2, continuedBy: 3 }), series({ id: 4 }), series({ id: 5, continuedBy: 99 })]);
	const ids = (list: Series[] | undefined) => list?.map((s) => s.id);
	expect([ids(by(chain, 2).links?.before), ids(by(chain, 2).links?.after), ids(by(chain, 3).links?.before)]).toEqual([[1], [3], [1, 2]]);
	expect([by(chain, 4).links, by(chain, 5).links]).toEqual([undefined, undefined]);
	const loop = linked([series({ id: 1, continuedBy: 2 }), series({ id: 2, continuedBy: 1 })]);
	expect(loop).toHaveLength(2);
});
