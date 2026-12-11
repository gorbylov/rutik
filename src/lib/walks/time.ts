// Час у заданому поясі, «собачий день» і слоти. Чисті функції: без бази й без годинника.
import type { Settings, Slot } from './types';

const MIN = 60_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
	let f = formatters.get(tz);
	if (!f) {
		f = new Intl.DateTimeFormat('en-CA', {
			timeZone: tz, hourCycle: 'h23',
			year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
		});
		formatters.set(tz, f);
	}
	return f;
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function localParts(ts: Date, tz: string): { y: number; m: number; d: number; h: number; min: number } {
	const p: Record<string, number> = {};
	for (const part of formatter(tz).formatToParts(ts)) if (part.type !== 'literal') p[part.type] = +part.value;
	return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute };
}

/** Місцевий час у поясі tz → момент UTC. Неіснуючий час (стрибок годинника) зсувається вперед. */
export function localToUtc(y: number, m: number, d: number, h: number, min: number, tz: string): Date {
	const wanted = Date.UTC(y, m - 1, d, h, min);
	let guess = wanted;
	for (let i = 0; i < 2; i++) {
		const p = localParts(new Date(guess), tz);
		guess -= Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - wanted;
	}
	return new Date(guess);
}

export function fmtTime(ts: Date, tz: string): string {
	const p = localParts(ts, tz);
	return `${pad(p.h)}:${pad(p.min)}`;
}

export function addDays(date: string, n: number): string {
	const [y, m, d] = date.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Початок «собачого дня» в хвилинах від опівночі: середина між вечірнім і ранковим слотом. */
export function dayStartMin(s: Settings): number {
	return Math.round((s.slotDefaults[2] + s.slotDefaults[0] + 1440) / 2) % 1440;
}

/** Чи починається «собачий день» ще до опівночі попередньої календарної доби. */
const startsBeforeMidnight = (s: Settings) => dayStartMin(s) > s.slotDefaults[2];

/** Дата «собачого дня», до якого належить момент. */
export function dogDate(ts: Date, s: Settings): string {
	const p = localParts(ts, s.tz);
	const date = isoDate(p.y, p.m, p.d);
	const minutes = p.h * 60 + p.min;
	if (startsBeforeMidnight(s)) return minutes >= dayStartMin(s) ? addDays(date, 1) : date;
	return minutes < dayStartMin(s) ? addDays(date, -1) : date;
}

/** Хвилини від місцевої опівночі дати dogDate; 00:30 наступної доби це 1470. */
export function minutesIntoDogDay(ts: Date, s: Settings): number {
	const p = localParts(ts, s.tz);
	const date = isoDate(p.y, p.m, p.d);
	const own = dogDate(ts, s);
	const dayDiff = date === own ? 0 : date > own ? 1 : -1;
	return dayDiff * 1440 + p.h * 60 + p.min;
}

/** Обернене до minutesIntoDogDay. */
export function atDogDayMinutes(date: string, minutes: number, s: Settings): Date {
	const dayOffset = Math.floor(minutes / 1440);
	const rest = minutes - dayOffset * 1440;
	const [y, m, d] = addDays(date, dayOffset).split('-').map(Number);
	return localToUtc(y, m, d, Math.floor(rest / 60), rest % 60, s.tz);
}

export function dogDayStart(date: string, s: Settings): Date {
	const start = dayStartMin(s);
	return atDogDayMinutes(date, startsBeforeMidnight(s) ? start - 1440 : start, s);
}

/** Слот моменту. Межі посередині між стартовими значеннями слотів. */
export function slotOf(ts: Date, s: Settings): Slot {
	const m = minutesIntoDogDay(ts, s);
	const [a, b, c] = s.slotDefaults;
	if (m < (a + b) / 2) return 0;
	return m < (b + c) / 2 ? 1 : 2;
}

export function isQuiet(ts: Date, s: Settings): boolean {
	const p = localParts(ts, s.tz);
	const m = p.h * 60 + p.min;
	const { startMin, endMin } = s.quiet;
	return startMin > endMin ? m >= startMin || m < endMin : m >= startMin && m < endMin;
}

/** Значення <input type="datetime-local"> як місцевий час у поясі tz. */
export function parseLocalInput(value: string, tz: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(value.trim());
	if (!m) return null;
	const [y, mo, d, h, min] = m.slice(1).map(Number);
	const check = new Date(Date.UTC(y, mo - 1, d, h, min));
	if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || min > 59) return null;
	return localToUtc(y, mo, d, h, min, tz);
}

export function toLocalInput(ts: Date, tz: string): string {
	const p = localParts(ts, tz);
	return `${isoDate(p.y, p.m, p.d)}T${pad(p.h)}:${pad(p.min)}`;
}

export { MIN };
