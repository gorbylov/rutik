import { expect, test } from 'vitest';
import { editSeries, movedRec, openedForm, type Scope } from './edit';
import { parseSeries } from './input';
import { findOccurrence, occurrences } from './recurrence';
import { at, rec, series } from './testkit';
import type { SeriesInput } from './types';

const good = { kind: 'pill', title: ' Від кліщів ', note: '', start: '2026-12-30', times: ['20:00', '08:00'], rec: { freq: 'week', n: 1, weekdays: [4, 2, 2], mode: 'date', end: { type: 'never' } }, notify: [1440, 0, 0] };
test('normalises a valid series', () => {
	expect(parseSeries(JSON.stringify(good))).toMatchObject({ ok: true, value: { title: 'Від кліщів', times: ['08:00', '20:00'], rec: { weekdays: [2, 4] }, notify: [0, 1440] } });
	expect(parseSeries(JSON.stringify({ ...good, rec: null, times: [] })).ok).toBe(true);
});
test.each<[object, string]>([
	[{ title: '   ' }, 'Впишіть назву.'],
	[{ times: ['08:00', '08:00'] }, 'Два однакові часи. Змініть один із них.'],
	[{ rec: { ...good.rec, end: { type: 'until', date: '2026-12-29' } } }, 'Повторення закінчується раніше, ніж починається.'],
	...[
		{ title: 'х'.repeat(61) }, { note: 'х'.repeat(301) }, { kind: 'syrup' }, { start: '2026-13-01' }, { start: '2027-02-29' }, { start: '1999-12-31' },
		{ times: ['25:00'] }, { times: ['1:00', '2:00', '3:00', '4:00', '5:00'] }, { times: '08:00' }, { notify: [5] }, { rec: 'daily' },
		{ rec: { ...good.rec, weekdays: [] } }, { rec: { ...good.rec, weekdays: [7] } }, { rec: { ...good.rec, n: 0 } }, { rec: { ...good.rec, n: '2' } }, { rec: { ...good.rec, n: 100 } },
		{ rec: { ...good.rec, freq: 'month', mode: 'nth' } }, { rec: { ...good.rec, end: { type: 'count', count: 366 } } }
	].map((p): [object, string] => [p, 'Невірні дані події.'])
])('rejects %j', (patch, message) => { expect(parseSeries(JSON.stringify({ ...good, ...patch }))).toEqual({ ok: false, message }); });
test.each(['', 'x', '[]', 'null', null, 7])('rejects raw %s', (raw) => { expect(parseSeries(raw)).toEqual({ ok: false, message: 'Невірні дані події.' }); });
test('unknown fields are dropped and unused ones normalised', () => {
	const raw = { ...good, id: 5, doses: [1], rec: { ...good.rec, freq: 'day', mode: 'last', extra: 1, end: { type: 'count', count: 3, date: 'x' } } };
	const r = parseSeries(JSON.stringify(raw));
	expect(r.ok && r.value).toEqual({
		kind: 'pill', title: 'Від кліщів', note: '', start: '2026-12-30', times: ['08:00', '20:00'], notify: [0, 1440],
		rec: { freq: 'day', n: 1, weekdays: [], mode: 'date', end: { type: 'count', count: 3 } }
	});
});
test('accepts the month modes the start offers and an end on the start day', () => {
	const rule = { ...good.rec, freq: 'month', mode: 'last', end: { type: 'until', date: '2026-12-30' } };
	expect(parseSeries(JSON.stringify({ ...good, rec: rule })).ok).toBe(true);
});
test('a rule without a single day is rejected', () => {
	// 30 грудня 2026 — середа; понеділок настане вже після кінця.
	const rule = { ...good.rec, weekdays: [0], end: { type: 'until', date: '2027-01-03' } };
	expect(parseSeries(JSON.stringify({ ...good, rec: rule }))).toEqual({ ok: false, message: 'Повторення закінчується раніше, ніж починається.' });
	expect(parseSeries(JSON.stringify({ ...good, rec: { ...rule, end: { type: 'until', date: '2027-01-04' } } })).ok).toBe(true);
});
test('an untouched date and rule of the opened event are not checked again', () => {
	// Четверту середу перенесли на 31 грудня (п’ятий четвер), а кінець серії раніший за нову дату.
	const rule = { ...good.rec, weekdays: [], freq: 'month', mode: 'nth', end: { type: 'until', date: '2026-12-30' } } as const;
	const form = { ...good, title: 'Від кліщів', times: [], notify: [0], start: '2026-12-31', rec: rule };
	const opened = form as unknown as SeriesInput;
	expect(parseSeries(JSON.stringify(form)).ok).toBe(false);
	expect(parseSeries(JSON.stringify({ ...form, note: 'інше' }), opened)).toMatchObject({ ok: true, value: { note: 'інше', rec: { mode: 'nth' } } });
	expect(parseSeries(JSON.stringify({ ...form, rec: { ...rule, n: 2, end: { type: 'never' } } }), opened).ok).toBe(true);
	expect(parseSeries(JSON.stringify({ ...form, start: '2026-12-30' }), opened).ok).toBe(false);
	expect(parseSeries(JSON.stringify({ ...form, rec: { ...rule, end: { type: 'until', date: '2026-12-29' } } }), opened).ok).toBe(false);
	expect(parseSeries(JSON.stringify({ ...form, rec: { ...rule, n: 0 } }), opened).ok).toBe(false);
});
test('a weekly series starts on the first day of its rule', () => {
	// 26 грудня 2026 — субота.
	const form = { ...good, title: 'Від кліщів', start: '2026-12-26', rec: { ...good.rec, n: 2, weekdays: [2] } };
	const start = (patch: object, opened?: object) => {
		const r = parseSeries(JSON.stringify({ ...form, ...patch }), opened as SeriesInput | undefined);
		return r.ok && r.value.start;
	};
	expect(start({})).toBe('2027-01-06');
	expect(start({ start: '2026-12-30' })).toBe('2026-12-30');
	expect(start({ rec: { ...form.rec, freq: 'day' } })).toBe('2026-12-26');
	expect(start({ note: 'інше' }, form)).toBe('2026-12-26');
	expect(start({ start: '2026-12-27' }, form)).toBe('2026-12-27');
	// Дату не міняли: прострочена подія не має переїхати на день нового правила.
	expect(start({}, { ...form, rec: { ...form.rec, freq: 'month', weekdays: [] } })).toBe('2026-12-26');
});
test.each<Scope>(['this', 'next', 'all'])('a moved weekly event moved again keeps the chosen date (%s)', (scope) => {
	// Середу 6 січня вже перенесли на четвер 7-го, тепер переносять на п’ятницю 8-го.
	const s = series({
		start: '2026-12-30', rec: rec({ freq: 'week', weekdays: [2] }),
		overrides: [{ keyDate: '2027-01-06', keyIdx: 0, cancelled: false, date: '2027-01-07', time: null, title: '', booked: false }]
	});
	const o = findOccurrence(s, { seriesId: s.id, keyDate: '2027-01-06', keyIdx: 0 })!;
	const opened = openedForm(s, o);
	const start = '2027-01-08';
	const parsed = parseSeries(JSON.stringify({ ...opened, start, rec: movedRec(opened.rec, opened.start, start) }), opened);
	if (!parsed.ok) throw new Error(parsed.message);
	const c = editSeries(s, o, parsed.value, scope, at('2026-12-29T09:00'));
	const list = [...(c.update ? [c.update] : []), ...c.insert.map((x, i) => ({ ...x, id: 10 + i }))];
	const days = occurrences(list, '2026-12-29', '2027-01-20').map((x) => x.date);
	if (scope === 'this') expect(days).toEqual(['2026-12-30', '2027-01-08', '2027-01-13', '2027-01-20']);
	expect(days).toContain(start);
	expect(days).toEqual([...new Set(days)]);
});
