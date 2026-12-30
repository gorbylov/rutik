import { expect, test } from 'vitest';
import { openedForm, thisAllowed } from './edit';
import { applyPreset, blankForm, modeText, nextTime, presetOf, presetsFor, presetText, previewDates, setFreq, setStart, setTimes, thisOnly, unitText } from './form';
import { parseSeries } from './input';
import { findOccurrence } from './recurrence';
import { rec, series } from './testkit';
import type { Override, Series, SeriesInput } from './types';

const DAY = '2026-12-30'; // середа, остання в місяці, п’ята за ліком
const pill = () => blankForm('pill', DAY);

test('blank forms', () => {
	expect(blankForm('pill', DAY)).toMatchObject({ start: DAY, times: [], notify: [0], rec: { freq: 'month', n: 1, mode: 'date' } });
	expect(blankForm('vaccine', DAY)).toMatchObject({ notify: [1440, 20160], rec: { freq: 'year' } });
});

test.each(['none', 'day', 'week', 'month-date', 'month-last', 'year'] as const)('preset %s round-trips', (p) => {
	expect(presetOf(applyPreset(pill(), p))).toBe(p);
});
test('preset month-nth round-trips where the week of the month allows it', () => {
	expect(presetOf(applyPreset(blankForm('pill', '2026-12-23'), 'month-nth'))).toBe('month-nth');
	expect(presetsFor('2026-12-23')).toContain('month-nth');
	expect(presetsFor(DAY)).toEqual(['none', 'day', 'week', 'month-date', 'month-last', 'year']);
});
test('anything beyond a preset is custom', () => {
	const f = pill();
	expect(presetOf({ ...f, rec: { ...f.rec!, n: 2 } })).toBe('custom');
	expect(presetOf({ ...f, rec: { ...f.rec!, end: { type: 'count', count: 7 } } })).toBe('custom');
	expect(presetOf({ ...f, rec: rec({ freq: 'week', weekdays: [0, 2] }) })).toBe('custom');
	expect(presetOf({ ...f, rec: rec({ freq: 'week', weekdays: [0] }) })).toBe('custom');
});
test('a month mode impossible for the date of a moved event is custom', () => {
	expect(presetOf({ ...pill(), rec: rec({ mode: 'nth' }) })).toBe('custom');
});

test('texts of the choices', () => {
	expect(presetsFor(DAY).map((p) => presetText(pill(), p))).toEqual(['Не повторювати', 'Щодня', 'Щотижня в середу', 'Щомісяця 30 числа', 'Щомісяця в останню середу', 'Щороку 30 грудня']);
	expect([modeText(pill(), 'date'), modeText(pill(), 'last')]).toEqual(['30 числа', 'в останню середу']);
	expect([unitText(1, 'day'), unitText(3, 'month'), unitText(5, 'week'), unitText(7, 'time')]).toEqual(['день', 'місяці', 'тижнів', 'разів']);
});

test('setStart follows the weekday and drops an impossible month mode', () => {
	expect(setStart(applyPreset(pill(), 'week'), '2026-12-31').rec!.weekdays).toEqual([3]);
	expect(setStart(applyPreset(pill(), 'month-last'), '2027-01-05').rec!.mode).toBe('date');
});

test('setFreq gives a week its day and keeps the interval and the end', () => {
	const f = { ...pill(), rec: rec({ n: 3, mode: 'last', end: { type: 'count', count: 5 } }) };
	expect(setFreq(f, 'week').rec).toEqual({ freq: 'week', n: 3, weekdays: [2], mode: 'date', end: { type: 'count', count: 5 } });
	expect(setFreq(setFreq(f, 'week'), 'day').rec!.weekdays).toEqual([]);
});

test('setTimes without hours merges short notices', () => {
	expect(setTimes({ ...pill(), times: ['08:00'], notify: [0, 30, 1440] }, []).notify).toEqual([0, 1440]);
});
test('setTimes with hours keeps the notices', () => {
	expect(setTimes({ ...pill(), times: ['08:00'], notify: [30, 60] }, ['08:00', '20:00'])).toMatchObject({ times: ['08:00', '20:00'], notify: [30, 60] });
});
test('nextTime proposes four different hours', () => {
	const times: string[] = [];
	for (let i = 0; i < 4; i++) times.push(nextTime(times));
	expect(times).toEqual(['09:00', '21:00', '01:00', '05:00']);
});
test('nextTime skips an hour that is already there', () => {
	expect(nextTime(['21:00', '09:00'])).toBe('13:00');
	expect(nextTime(['13:00', '09:00'])).toBe('17:00');
});

// ——— Найближчі дати ———

test('preview: the four nearest dates of a new event', () => {
	expect(previewDates(pill())).toEqual([DAY, '2027-01-30', '2027-02-28', '2027-03-30']);
	expect(previewDates({ ...pill(), rec: null })).toEqual([DAY]);
	expect(previewDates({ ...pill(), rec: rec({ end: { type: 'count', count: 2 } }) })).toEqual([DAY, '2027-01-30']);
	expect(previewDates({ ...pill(), rec: rec({ end: { type: 'until', date: '2026-12-01' } }) })).toEqual([]);
});
test('preview: a rare rule still gives dates', () => {
	expect(previewDates({ ...pill(), rec: rec({ freq: 'year', n: 20 }) })).toEqual([DAY, '2046-12-30', '2066-12-30', '2086-12-30']);
});
test('preview: an unchanged visit does not move the later dates', () => {
	const f = { ...pill(), start: '2027-01-05', rec: rec({ freq: 'year' }) };
	expect(previewDates(f, { form: f, keyDate: '2027-01-09' })).toEqual(['2027-01-05', '2028-01-09', '2029-01-09', '2030-01-09']);
	expect(previewDates(setStart(f, '2027-01-07'), { form: f, keyDate: '2027-01-09' })).toEqual(['2027-01-07', '2028-01-07', '2029-01-07', '2030-01-07']);
});

// ——— «Лише ця подія» ———

const over = (keyDate: string, p: Partial<Override> = {}): Override => ({ keyDate, keyIdx: 0, cancelled: false, date: keyDate, time: null, title: '', booked: false, ...p });
const daily = (p: Partial<Series> = {}) => series({ start: DAY, times: ['08:00', '20:00'], rec: rec({ freq: 'day' }), notify: [0, 30], note: 'з їжею', ...p });
const weekly = (p: Partial<Series> = {}) => series({ start: DAY, rec: rec({ freq: 'week', weekdays: [0, 2] }), ...p });

const CASES: [string, Series, number, Partial<SeriesInput>, boolean][] = [
	['nothing changed', daily(), 1, {}, true],
	['title', daily(), 1, { title: 'Інший' }, true],
	['own hour', daily(), 1, { times: ['08:00', '21:30'] }, true],
	['another hour', daily(), 1, { times: ['07:00', '20:00'] }, false],
	['an added hour', daily(), 1, { times: ['08:00', '14:00', '20:00'] }, false],
	['own hour removed', daily(), 1, { times: ['08:00'] }, true],
	['another hour removed', daily(), 1, { times: ['20:00'] }, false],
	['an hour given to a whole-day event', weekly(), 0, { times: ['10:00'] }, true],
	['own hour after a move', daily({ overrides: [over(DAY, { keyIdx: 1, time: '21:30' })] }), 1, { times: ['08:00', '22:00'] }, true],
	['note', daily(), 1, { note: 'натще' }, false],
	['notices', daily(), 1, { notify: [0] }, false],
	['kind', daily(), 1, { kind: 'vaccine' }, false],
	['the end', daily(), 1, { rec: rec({ freq: 'day', end: { type: 'count', count: 7 } }) }, false],
	['repetition removed', daily(), 1, { rec: null }, false],
	['date, the weekday follows', weekly(), 0, { start: '2026-12-31', rec: rec({ freq: 'week', weekdays: [0, 3] }) }, true],
	['date, the weekday does not follow', weekly(), 0, { start: '2026-12-31' }, false]
];
test.each(CASES)('thisOnly agrees with the server: %s', (_, s, keyIdx, patch, allowed) => {
	const o = findOccurrence(s, { seriesId: s.id, keyDate: DAY, keyIdx })!;
	const opened = openedForm(s, o);
	const f = { ...opened, ...patch };
	expect(thisAllowed(s, o, f)).toBe(allowed);
	expect(thisOnly(opened, o.time, f)).toBe(allowed);
});

test('a form built by these functions passes the server check', () => {
	const forms = [pill(), blankForm('vaccine', DAY), setTimes(applyPreset(pill(), 'week'), ['09:00', '21:00']), setFreq(pill(), 'week'), applyPreset(pill(), 'none')];
	for (const f of forms) expect(parseSeries(JSON.stringify({ ...f, title: 'Від кліщів' })).ok).toBe(true);
});
