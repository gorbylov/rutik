// Перевірка форми події: єдиний захист від сторонніх даних. Чисті функції.
import { sameRule } from './edit';
import { monthModes, seriesDates } from './recurrence';
import { daysFrom } from './rekey';
import type { End, Rec, SeriesInput } from './types';

export const NOTIFY = [0, 30, 60, 1440, 10080, 20160] as const;

const INVALID = 'Невірні дані події.';
const NO_TITLE = 'Впишіть назву.';
const SAME_TIMES = 'Два однакові часи. Змініть один із них.';
const ENDS_BEFORE_START = 'Повторення закінчується раніше, ніж починається.';

export function isDate(v: unknown): v is string {
	if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v < '2000-01-01' || v > '2100-12-31') return false;
	const ms = Date.parse(v);
	// Date.parse приймає 30 лютого й переносить його на березень.
	return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === v;
}

export function isTime(v: unknown): v is string {
	return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

class Rejected extends Error {}

function check(ok: unknown, message = INVALID): asserts ok {
	if (!ok) throw new Rejected(message);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const oneOf = <T>(list: readonly T[], v: unknown): v is T => list.includes(v as T);
const unique = <T>(list: T[]) => [...new Set(list)];

function parseEnd(raw: unknown): End {
	check(isObject(raw));
	if (raw.type === 'never') return { type: 'never' };
	if (raw.type === 'count') {
		check(isInt(raw.count, 1, 365));
		return { type: 'count', count: raw.count };
	}
	check(raw.type === 'until' && isDate(raw.date));
	return { type: 'until', date: raw.date };
}

function parseRec(raw: unknown, start: string, opened?: SeriesInput): Rec | null {
	if (raw === null) return null;
	check(isObject(raw));
	const { freq, n, weekdays, mode } = raw;
	check(oneOf(['day', 'week', 'month', 'year'] as const, freq));
	check(isInt(n, 1, 99));
	check(Array.isArray(weekdays) && weekdays.every((w) => isInt(w, 0, 6)));
	check(oneOf(['date', 'nth', 'last'] as const, mode));
	check(freq !== 'week' || weekdays.length);
	const rec: Rec = {
		freq,
		n,
		weekdays: freq === 'week' ? unique(weekdays as number[]).sort((a, b) => a - b) : [],
		mode: freq === 'month' ? mode : 'date',
		end: parseEnd(raw.end)
	};
	// Подію могли перенести туди, де правило серії неможливе: незмінене людиною не перевіряємо.
	const before = opened?.start === start ? opened.rec : null;
	check(freq !== 'month' || monthModes(start).includes(mode) || (before?.freq === freq && before.mode === mode));
	if (before && sameRule(before, rec)) return rec;
	// «До дати», раніше за перший день за правилом, лишило б серію без жодної події.
	check(rec.end.type !== 'until' || seriesDates({ start, rec }, rec.end.date).length, ENDS_BEFORE_START);
	return rec;
}

const firstDay = (start: string, rec: Rec) => daysFrom({ start, rec }, start)[0] ?? start;

function parse(raw: unknown, opened?: SeriesInput): SeriesInput {
	check(typeof raw === 'string');
	const data: unknown = JSON.parse(raw);
	check(isObject(data));
	const { kind, start, times, notify } = data;
	check(typeof data.title === 'string' && typeof data.note === 'string');
	const title = data.title.trim();
	const note = data.note.trim();
	check(title, NO_TITLE);
	// Нульовий символ база не прийме.
	check(title.length <= 60 && note.length <= 300 && !`${title}${note}`.includes('\0'));
	check(oneOf(['pill', 'vaccine'] as const, kind));
	check(isDate(start));
	check(Array.isArray(times) && times.length <= 4 && times.every(isTime));
	check(unique(times).length === times.length, SAME_TIMES);
	check(Array.isArray(notify) && notify.every((x) => oneOf(NOTIFY, x)));
	const rec = parseRec(data.rec, start, opened);
	return {
		kind,
		title,
		note,
		// Нова тижнева серія починається з першого дня за правилом. У відкритої події start — дата самої події: її не чіпаємо.
		start: rec?.freq === 'week' && !opened ? firstDay(start, rec) : start,
		times: [...(times as string[])].sort(),
		rec,
		notify: unique(notify as number[]).sort((a, b) => a - b)
	};
}

/** JSON із форми → нормалізована серія; зайві поля не копіюються. opened — openedForm події, яку змінюють. */
export function parseSeries(raw: unknown, opened?: SeriesInput): { ok: true; value: SeriesInput } | { ok: false; message: string } {
	try {
		return { ok: true, value: parse(raw, opened) };
	} catch (e) {
		return { ok: false, message: e instanceof Rejected ? e.message : INVALID };
	}
}
