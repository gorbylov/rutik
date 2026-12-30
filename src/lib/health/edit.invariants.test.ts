// Властивості, які має зберегти будь-яка зміна серії: таблиця серій × відкритих подій × змін.
import { describe, expect, test } from 'vitest';
import { weekdayOf } from '../walks/schedule';
import { addDays } from '../walks/time';
import { bookVisit, type Change, deleteFrom, editSeries, movedRec, openedForm, type Scope, thisAllowed } from './edit';
import { findOccurrence, occurrences } from './recurrence';
import { pendingOf, statusOf } from './status';
import { at, dose, rec, series } from './testkit';
import type { Dose, LocalNow, Occurrence, Override, Rec, Series, SeriesInput } from './types';

const over = (keyDate: string, p: Partial<Override> = {}): Override => ({ keyDate, keyIdx: 0, cancelled: false, date: keyDate, time: null, title: '', booked: false, ...p });
const given = (...days: string[]) => days.map((d) => dose(d));
const weekly = (...weekdays: number[]) => rec({ freq: 'week', weekdays });
const yearly = { kind: 'vaccine', start: '2027-01-09', rec: rec({ freq: 'year' }) } as const;

const morning = at('2026-12-30T09:00');
type Case = [name: string, s: Series, keys: [string, number?][], now?: LocalNow];
const CASES: Case[] = [
	['щорічна вакцина, візит на день раніше', series({ ...yearly, overrides: [over('2027-01-09', { date: '2027-01-08', time: '10:00', booked: true })] }), [['2027-01-09'], ['2028-01-09']]],
	['щорічна вакцина, візит пізніше', series({ ...yearly, overrides: [over('2027-01-09', { date: '2027-01-12', time: '10:00', booked: true })] }), [['2027-01-09']]],
	['щомісячна, перенесена й дана', series({ start: '2026-10-26', overrides: [over('2026-12-26', { date: '2026-12-30' })], doses: [...given('2026-10-26', '2026-11-26'), dose('2026-12-26', { givenDate: '2026-12-30' })] }), [['2026-12-26'], ['2026-11-26'], ['2027-01-26']]],
	['неповторювана вакцина, візит, дана', series({ kind: 'vaccine', start: '2026-12-29', rec: null, overrides: [over('2026-12-29', { date: '2026-12-28', time: '10:00', booked: true })], doses: [dose('2026-12-29', { givenDate: '2026-12-28' })] }), [['2026-12-29']]],
	['щосереди, перенесена на четвер', series({ start: '2026-12-09', rec: weekly(2), overrides: [over('2026-12-30', { date: '2026-12-31' })], doses: given('2026-12-09', '2026-12-16', '2026-12-23') }), [['2026-12-30'], ['2027-01-06']]],
	['дві години, вечірня пізніше', series({ start: '2026-12-28', times: ['08:00', '20:00'], rec: rec({ freq: 'day' }), overrides: [over('2026-12-30', { keyIdx: 1, time: '21:30' })], doses: [dose('2026-12-29', { keyIdx: 1 }), dose('2026-12-30')] }), [['2026-12-30', 1], ['2026-12-30', 0], ['2026-12-31', 1]]],
	['четверта середа, перенесена в п’ятий тиждень', series({ start: '2026-11-25', rec: rec({ mode: 'nth' }), overrides: [over('2026-12-23', { date: '2026-12-31' })], doses: given('2026-11-25') }), [['2026-12-23'], ['2027-01-27']]],
	['остання середа, перенесена на початок місяця', series({ start: '2026-11-25', rec: rec({ mode: 'last' }), overrides: [over('2026-12-30', { date: '2027-01-04' })], doses: given('2026-11-25') }), [['2026-12-30'], ['2027-01-27']]],
	['31 число', series({ start: '2026-10-31', doses: given('2026-10-31', '2026-11-30') }), [['2027-02-28'], ['2026-12-31'], ['2027-03-31']]],
	['29 лютого', series({ ...yearly, start: '2024-02-29', doses: given('2024-02-29', '2025-02-28', '2026-02-28') }), [['2027-02-28'], ['2028-02-29']]],
	['курс на 7 днів', series({ start: '2026-12-28', times: ['08:00', '20:00'], rec: rec({ freq: 'day', end: { type: 'count', count: 7 } }), doses: ['2026-12-28', '2026-12-29'].flatMap((d) => [dose(d), dose(d, { keyIdx: 1 })]) }), [['2026-12-30'], ['2026-12-31', 1], ['2026-12-28'], ['2026-12-29', 1]]],
	['місячний курс до дати, 31 число', series({ start: '2026-12-31', rec: rec({ end: { type: 'until', date: '2027-05-31' } }) }), [['2026-12-31'], ['2027-02-28']]],
	['дана наперед', series({ start: '2026-12-09', rec: weekly(2), doses: [...given('2026-12-09'), dose('2026-12-30', { givenDate: '2026-12-28' })] }), [['2026-12-30'], ['2026-12-23'], ['2027-01-06']], at('2026-12-29T09:00')],
	['щосереди, 16-те пропущене, 23-тє чекає', series({ start: '2026-12-09', rec: weekly(2), doses: given('2026-12-09') }), [['2026-12-23'], ['2026-12-16'], ['2026-12-30'], ['2026-12-09']], at('2026-12-29T09:00')],
	['прострочена щомісячна', series({ start: '2026-07-26', doses: given('2026-07-26', '2026-10-26', '2026-11-26') }), [['2026-12-26'], ['2026-11-26'], ['2027-01-26'], ['2026-09-26']]],
	['прострочена, перенесена пізніше', series({ start: '2026-10-20', overrides: [over('2026-12-20', { date: '2026-12-28' })], doses: given('2026-10-20') }), [['2026-12-20'], ['2027-01-20'], ['2026-11-20']]],
	['понеділок і середа, середа чекає', series({ start: '2026-12-07', rec: weekly(0, 2), doses: given('2026-12-07', '2026-12-09', '2026-12-28') }), [['2026-12-30'], ['2027-01-04'], ['2026-12-28']]],
	['ранкова пропущена, вечірня дана', series({ start: '2026-12-28', times: ['08:00', '20:00'], rec: rec({ freq: 'day' }), doses: [dose('2026-12-30', { keyIdx: 1 })] }), [['2026-12-30'], ['2026-12-30', 1], ['2026-12-31']], at('2026-12-30T21:00')],
	['щосереди, усе дано', series({ start: '2026-12-09', rec: weekly(2), doses: given('2026-12-09', '2026-12-16', '2026-12-23', '2026-12-30') }), [['2026-12-16'], ['2026-12-30'], ['2027-01-06']]],
	['щосереди о 08:00 і 20:00, вечірня прострочена', series({ start: '2026-12-16', times: ['08:00', '20:00'], rec: weekly(0), doses: [dose('2026-12-21')] }), [['2026-12-28', 1], ['2027-01-04'], ['2026-12-21']]]
];

const occ = (s: Series, [keyDate, keyIdx = 0]: [string, number?]) => findOccurrence(s, { seriesId: s.id, keyDate, keyIdx })!;
const rows = CASES.flatMap(([name, s, keys, now = morning]) => keys.map((key) => ({ name: `${name}: ${key.join(' №')}`, s, o: occ(s, key), now })));

const after = (c: Change): Series[] => [...(c.update ? [c.update] : []), ...c.insert.map((x, i) => ({ ...x, id: 100 + i }))];
const waiting = (list: Series[], now: LocalNow) => list.flatMap((s) => pendingOf(s, now) ?? []);
const face = (o: Occurrence) => ({ date: o.date, time: o.time, booked: o.booked, title: o.title, orphan: o.orphan });
const record = ({ givenDate, givenAt, userId, note }: Dose) => [givenDate, givenAt, userId, note].join('|');
const records = (list: Series[]) => list.flatMap((s) => s.doses.map(record)).sort();
/** Усе, крім пропущених: їх поділ серії може сховати. */
const seen = (list: Series[], now: LocalNow) =>
	list
		.flatMap((s) => occurrences([s], '2024-01-01', '2029-12-31').filter((o) => statusOf(o, s, now) !== 'missed'))
		.map((o) => JSON.stringify([face(o), o.dose && record(o.dose)]))
		.sort();

/** Жодної миті за наступні 60 днів обидві серії не просять разом. Чекання міняється лише в моменти подій. */
function neverTwice(list: Series[], now: LocalNow) {
	const events = list.flatMap((s) => occurrences([s], now.date, addDays(now.date, 60)));
	const twice = [...new Set(events.map((o) => `${o.date}T${o.time ?? '00:00'}`))].filter((moment) => {
		const then = at(moment);
		return (then.date > now.date || then.min >= now.min) && waiting(list, then).length > 1;
	});
	expect(twice).toEqual([]);
}

test('форма відкривається з датою й годиною самої події', () => {
	expect(rows.every(({ o }) => o)).toBe(true);
});

describe.each(rows)('лише примітка: $name', ({ s, o, now }) => {
	test.each<Scope>(['all', 'next'])('%s', (scope) => {
		const copy = structuredClone(s);
		const c = editSeries(s, o, { ...openedForm(s, o), note: 'Після їжі' }, scope, now);
		const list = after(c);
		expect(seen(list, now)).toEqual(seen([s], now));
		expect(waiting(list, now).map(face)).toEqual(waiting([s], now).map(face));
		expect(list.at(-1)!.note).toBe('Після їжі');
		expect(s).toEqual(copy);
		neverTwice(list, now);
	});
});

const noEnd = { type: 'never' } as const;
type Edit = { name: string; f: SeriesInput; moved: boolean; by: 'date' | 'times' | 'rule' };
function edits(s: Series, o: Occurrence): Edit[] {
	const form = openedForm(s, o);
	const shifts = [-31, -7, -2, -1, 1, 2, 7, 31].map((n): Edit => {
		const start = addDays(form.start, n);
		return { name: `дата ${n}`, f: { ...form, start, rec: movedRec(form.rec, form.start, start) }, moved: true, by: 'date' };
	});
	const times = [[], ['07:00'], ['08:00'], ['09:00'], ['06:00', '08:00', '20:00'], ['20:00']].map((t): Edit => ({ name: `години ${t}`, f: { ...form, times: t }, moved: false, by: 'times' }));
	const here = weekdayOf(form.start);
	const rules: [string, Rec | null][] = [
		['щодня', rec({ freq: 'day' })],
		['кожні 3 дні', rec({ freq: 'day', n: 3 })],
		['щотижня', weekly(here)],
		['щотижня в інший день', weekly((here + 2) % 7)],
		['раз на два місяці', rec({ n: 2 })],
		['остання', rec({ mode: 'last' })],
		['щороку', rec({ freq: 'year' })],
		['без повторення', null],
		['без кінця', form.rec && { ...form.rec, end: noEnd }],
		['12 разів', form.rec && { ...form.rec, end: { type: 'count', count: 12 } }]
	];
	return [...shifts, ...times, ...rules.map(([name, r]): Edit => ({ name, f: { ...form, rec: r }, moved: false, by: 'rule' }))];
}

function checkRecords(before: Series, list: Series[]) {
	expect(records(list)).toEqual(records([before]));
	for (const x of list) {
		const keys = x.doses.map((d) => `${d.keyDate}|${d.keyIdx}`);
		expect(new Set(keys).size).toBe(keys.length);
		expect(x.doses.every((d) => d.keyIdx >= 0 && d.keyIdx <= 3)).toBe(true);
		expect(x.overrides.length).toBe(new Set(x.overrides.map((d) => `${d.keyDate}|${d.keyIdx}`)).size);
	}
}

describe.each(rows)('будь-яка зміна: $name', ({ s, o, now }) => {
	const was = pendingOf(s, now);
	const own = !!was && was.keyDate === o.keyDate && was.keyIdx === o.keyIdx;
	const nextUndone = (list: Series[]) =>
		list.flatMap((x) => occurrences([x], addDays(now.date, 1), '2029-12-31').filter((e) => !e.dose)).map((e) => e.date).sort()[0];

	test.each(edits(s, o).flatMap((e) => (['this', 'next', 'all'] as const).map((scope) => ({ ...e, scope }))))('$name, $scope', ({ f, moved, by, scope }) => {
		if (scope === 'this' && (!s.rec || !thisAllowed(s, o, f))) return;
		const list = after(editSeries(s, o, f, scope, now));
		checkRecords(s, list);
		const wait = waiting(list, now);
		// Одна таблетка — щонайбільше одне прохання.
		expect(wait.length).toBeLessThanOrEqual(1);
		const [p] = wait;
		if (!was && p) {
			expect(o.dose).toBeNull();
			expect(p.date).toBe(f.start);
		}
		// Прострочене не зникає; порція, перенесена на пізніше сьогодні, теж на місці. Щоденна за добу перестає чекати сама.
		if (was && !(own && moved)) {
			const later = list.flatMap((x) => occurrences([x], now.date, now.date)).some((e) => !e.dose);
			const sameDay = by === 'times' && list.some((x) => x.doses.some((d) => d.keyDate === was.keyDate));
			const givenLater = !!o.dose && f.start > was.date;
			// Решту щоденного курсу людина сама перенесла в минуле.
			const past = s.rec?.freq === 'day' && f.start < was.date;
			if (!sameDay && !givenLater && !past) expect(!!p || later).toBe(true);
		}
		if (scope === 'next') neverTwice(list, now);
		// Зсув уперед не просить дози раніше, ніж просив би без нього.
		if (by === 'date' && !was && f.start > o.date && scope !== 'this' && !s.overrides.length) {
			const first = nextUndone(list);
			const limit = nextUndone([s]);
			if (first && limit && first !== f.start) expect(first >= limit).toBe(true);
		}
	});

	test.each<Scope>(['this', 'next'])('видалення: %s', (scope) => {
		if (!s.rec) return;
		const c = deleteFrom(s, o, scope, now);
		if (c.remove) expect(s.doses).toEqual([]);
		else checkRecords(s, after(c));
		const wait = waiting(after(c), now);
		const gone = !!was && (scope === 'this' ? own : was.keyDate >= o.keyDate);
		expect(wait.map(face)).toEqual(was && !gone ? [face(was)] : []);
	});

	test.each([-1, 0, 6])('візит через %i дн.', (n) => {
		const date = addDays(now.date, n);
		const c = bookVisit(s, o, date, '08:30', now);
		checkRecords(s, after(c));
		for (const p of waiting(after(c), now)) expect([was?.keyDate, o.keyDate]).toContain(p.keyDate);
		expect(occurrences(after(c), date, date)).toContainEqual(expect.objectContaining({ keyDate: o.keyDate, time: '08:30', booked: true }));
		if (was && !own && n > 0) expect(waiting(after(c), now).map(face)).toEqual([face(was)]);
	});
});
