// Повторення, як у Google Calendar: дні серії, події проміжку, правило словами. Чисті функції.
import { plural } from '../walks/format';
import { DAY_SHORT, weekdayOf } from '../walks/schedule';
import { addDays } from '../walks/time';
import { addMonths, fmtDate } from './dates';
import type { Dose, Key, MonthMode, Occurrence, Override, Rec, Series, SeriesInput } from './types';

type Rule = Pick<SeriesInput, 'start' | 'rec'>;

export const dayOfMonth = (date: string) => Number(date.slice(8));
export const monthLength = (date: string) => dayOfMonth(addDays(addMonths(`${date.slice(0, 8)}01`, 1), -1));
/** Котрий це такий день тижня в місяці: 1–5. */
const weekOfMonth = (date: string) => Math.ceil(dayOfMonth(date) / 7);
const isLastWeek = (date: string) => dayOfMonth(date) + 7 > monthLength(date);

/** i-та місячна дата. Рахується від start, щоб після короткого місяця повернулося 31 число. */
function monthly(start: string, i: number, mode: MonthMode): string {
	if (mode === 'date') return addMonths(start, i);
	const first = addMonths(`${start.slice(0, 8)}01`, i);
	const weekday = weekdayOf(start);
	if (mode === 'last') {
		const last = addDays(first, monthLength(first) - 1);
		return addDays(last, -((weekdayOf(last) - weekday + 7) % 7));
	}
	return addDays(first, ((weekday - weekdayOf(first) + 7) % 7) + 7 * (weekOfMonth(start) - 1));
}

/** Дні періоду номер i (для тижнів їх може бути кілька); from — його початок, за яким видно, що межу пройдено. */
function period(start: string, rec: Rec, i: number): { from: string; days: string[] } {
	const k = i * rec.n;
	if (rec.freq === 'week') {
		const monday = addDays(start, 7 * k - weekdayOf(start));
		return { from: monday, days: rec.weekdays.map((w) => addDays(monday, w)).filter((d) => d >= start) };
	}
	const day = rec.freq === 'day' ? addDays(start, k) : rec.freq === 'month' ? monthly(start, k, rec.mode) : addMonths(start, 12 * k);
	return { from: day, days: [day] };
}

/** Дата номер i правила без тижнів; від'ємний i — назад від start. */
export const stepDay = (start: string, rec: Rec, i: number): string => period(start, rec, i).from;

type Built = { days: string[]; next: number; done: boolean };
/** Уже пораховані дні останніх правил: одне правило питають багато разів. */
const built = new Map<string, Built>();
const BUILT_LIMIT = 32;

/** Дні за правилом від start до upto включно, без винятків. Щоразу новий масив. */
export function seriesDates({ start, rec }: Rule, upto: string): string[] {
	if (!rec) return start <= upto ? [start] : [];
	const key = JSON.stringify([start, rec]);
	let entry = built.get(key);
	if (!entry) {
		if (built.size >= BUILT_LIMIT) built.delete(built.keys().next().value!);
		built.set(key, (entry = { days: [], next: 0, done: false }));
	}
	extend(start, rec, entry, upto);
	return entry.days.slice(0, countUpTo(entry.days, upto));
}

/** Дораховує цілі періоди, поки їхній початок не пізніший за upto. */
function extend(start: string, rec: Rec, entry: Built, upto: string): void {
	const { end } = rec;
	const until = end.type === 'until' ? end.date : null;
	const count = end.type === 'count' ? end.count : Infinity;
	while (!entry.done) {
		const { from, days } = period(start, rec, entry.next);
		if (until !== null && from > until) entry.done = true;
		if (entry.done || from > upto) return;
		for (const day of days) {
			if ((until !== null && day > until) || entry.days.length >= count) {
				entry.done = true;
				return;
			}
			entry.days.push(day);
		}
		entry.next++;
	}
}

/** Скільки днів упорядкованого списку не пізніші за upto. */
export function countUpTo(days: string[], upto: string): number {
	let low = 0;
	let high = days.length;
	while (low < high) {
		const mid = (low + high) >> 1;
		if (days[mid] <= upto) low = mid + 1;
		else high = mid;
	}
	return low;
}

/** Спершу близькі дні; далекі лише для рідкісних повторень. */
export const WINDOWS = [400, 36_890];

/** Перші n днів правила, не раніші за from, які підходять. */
export function daysFrom(rule: { start: string; rec: Rec | null }, from: string, n = 1, fits: (day: string) => boolean = () => true): string[] {
	let days: string[] = [];
	for (const window of WINDOWS) {
		days = seriesDates(rule, addDays(from, window)).filter((d) => d >= from && fits(d)).slice(0, n);
		if (days.length === n) break;
	}
	return days;
}

type Stored = { override?: Override; dose: Dose | null };
const slotKey = (keyDate: string, keyIdx: number) => `${keyDate}|${keyIdx}`;

/** Подія за ключем з урахуванням винятку й запису; ruled — чи дає правило день keyDate. */
function resolve(s: Series, keyDate: string, keyIdx: number, ruled: boolean, { override, dose }: Stored): Occurrence | null {
	const times = s.times.length ? s.times : [null];
	const base = { seriesId: s.id, keyDate, keyIdx, kind: s.kind, dose };

	// Записане не зникає, навіть якщо графік потім змінили.
	if (!ruled || keyIdx >= times.length) {
		return dose && { ...base, title: s.title, date: dose.givenDate, time: null, booked: false, orphan: true };
	}
	if (override?.cancelled && !dose) return null;
	const date = override?.date ?? keyDate;
	if (!dose && s.activeFrom && keyDate < s.activeFrom) return null;
	return {
		...base,
		title: override?.title || s.title,
		date,
		time: override ? override.time : times[keyIdx],
		booked: override?.booked ?? false,
		orphan: false
	};
}

/** Порядок подій: дата, потім година; без години — перші. */
export const sortKey = (o: Occurrence) => `${o.date} ${o.time ?? ''}`;

/** Перші за ключем, як у Array.find. */
function byKey<T extends { keyDate: string; keyIdx: number }>(list: T[]): Map<string, T> {
	const map = new Map<string, T>();
	for (const x of list) if (!map.has(slotKey(x.keyDate, x.keyIdx))) map.set(slotKey(x.keyDate, x.keyIdx), x);
	return map;
}

/** Події з датою (після перенесення) у [from, to], за датою й часом; без часу — перші. */
export function occurrences(list: Series[], from: string, to: string): Occurrence[] {
	const out: Occurrence[] = [];
	for (const s of list) {
		// Перенести подію можна як завгодно далеко, тому ключі винятків і записів беруться окремо від проміжку.
		const stored = [...s.overrides, ...s.doses];
		const horizon = stored.reduce((max, x) => (x.keyDate > max ? x.keyDate : max), to);
		const storedDays = new Set(stored.map((x) => x.keyDate));
		const overrides = byKey(s.overrides);
		const doses = byKey(s.doses);
		const ruled = new Set(seriesDates(s, horizon));
		const keys = new Map<string, [string, number]>();
		for (const day of ruled) {
			// Без винятку чи запису дата події збігається з днем за правилом: поза проміжком її не розбираємо.
			if ((day < from || day > to) && !storedDays.has(day)) continue;
			for (let i = 0; i < Math.max(1, s.times.length); i++) keys.set(slotKey(day, i), [day, i]);
		}
		for (const x of stored) keys.set(slotKey(x.keyDate, x.keyIdx), [x.keyDate, x.keyIdx]);
		for (const [key, [keyDate, keyIdx]] of keys) {
			const o = resolve(s, keyDate, keyIdx, ruled.has(keyDate), { override: overrides.get(key), dose: doses.get(key) ?? null });
			if (o && o.date >= from && o.date <= to) out.push(o);
		}
	}
	return out.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

export function findOccurrence(s: Series, key: Key): Occurrence | null {
	if (key.seriesId !== s.id) return null;
	const { keyDate, keyIdx } = key;
	const same = (x: { keyDate: string; keyIdx: number }) => x.keyDate === keyDate && x.keyIdx === keyIdx;
	const ruled = seriesDates(s, keyDate).at(-1) === keyDate;
	return resolve(s, keyDate, keyIdx, ruled, { override: s.overrides.find(same), dose: s.doses.find(same) ?? null });
}

/** Режими, можливі для дати: date завжди; nth, якщо тиждень місяця 1–4; last, якщо день тижня останній. */
export function monthModes(date: string): MonthMode[] {
	const modes: MonthMode[] = ['date'];
	if (weekOfMonth(date) <= 4) modes.push('nth');
	if (isLastWeek(date)) modes.push('last');
	return modes;
}

const EVERY = { day: 'щодня', week: 'щотижня', month: 'щомісяця', year: 'щороку' };
const UNITS: Record<Rec['freq'], [string, string, string]> = {
	day: ['день', 'дні', 'днів'],
	week: ['тиждень', 'тижні', 'тижнів'],
	month: ['місяць', 'місяці', 'місяців'],
	year: ['рік', 'роки', 'років']
};
// Дні тижня в знахідному відмінку; середа, п’ятниця, субота й неділя — жіночого роду.
const ON_DAY = ['понеділок', 'вівторок', 'середу', 'четвер', 'п’ятницю', 'суботу', 'неділю'];
const FEMININE = [false, false, true, false, true, true, true];
const ORDINAL = { masculine: ['перший', 'другий', 'третій', 'четвертий'], feminine: ['першу', 'другу', 'третю', 'четверту'] };

export function ruleText({ start, rec }: Rule, today: string): string {
	if (!rec) return 'не повторюється';
	let text = rec.n > 1 ? `кожні ${plural(rec.n, ...UNITS[rec.freq])}` : EVERY[rec.freq];
	const weekday = weekdayOf(start);
	const feminine = FEMININE[weekday];
	if (rec.freq === 'week') {
		text += rec.weekdays.length === 1 ? ` в ${ON_DAY[rec.weekdays[0]]}` : `: ${rec.weekdays.map((w) => DAY_SHORT[w]).join(', ')}`;
	} else if (rec.freq === 'month') {
		if (rec.mode === 'date') text += ` ${dayOfMonth(start)} числа`;
		else {
			const which = rec.mode === 'last'
				? feminine ? 'останню' : 'останній'
				: ORDINAL[feminine ? 'feminine' : 'masculine'][weekOfMonth(start) - 1];
			text += ` в ${which} ${ON_DAY[weekday]}`;
		}
	} else if (rec.freq === 'year') {
		// Без року: дата повторюється щороку.
		text += ` ${fmtDate(start, start)}`;
	}
	if (rec.end.type === 'until') text += `, до ${fmtDate(rec.end.date, today)}`;
	if (rec.end.type === 'count') text += `, ${plural(rec.end.count, 'раз', 'рази', 'разів')}`;
	return text;
}
