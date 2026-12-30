// Календарні дати 'YYYY-MM-DD' і їхні тексти. Чисті функції.
import { plural } from '../walks/format';
import { localParts } from '../walks/time';
import type { LocalNow } from './types';

const MONTH_GENITIVE = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];

const pad = (n: number) => String(n).padStart(2, '0');

export function localNow(ts: Date, tz: string): LocalNow {
	const p = localParts(ts, tz);
	return { date: `${p.y}-${pad(p.m)}-${pad(p.d)}`, min: p.h * 60 + p.min };
}

/** Мить як 'YYYY-MM-DDTHH:MM'; такі рядки можна порівнювати. */
export const clockOf = (now: LocalNow) => `${now.date}T${pad(Math.floor(now.min / 60))}:${pad(now.min % 60)}`;

/** n місяців уперед; якщо числа в місяці немає — останній день. */
export function addMonths(date: string, n: number): string {
	const [y, m, d] = date.split('-').map(Number);
	const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
	return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Скільки днів від a до b; від'ємне, якщо b раніше. */
export function daysBetween(a: string, b: string): number {
	return (Date.parse(b) - Date.parse(a)) / 86_400_000;
}

/** '30 грудня'; рік додається, якщо він не такий, як у today: '9 січня 2027'. */
export function fmtDate(date: string, today: string): string {
	const [y, m, d] = date.split('-').map(Number);
	const year = date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${y}`;
	return `${d} ${MONTH_GENITIVE[m - 1]}${year}`;
}

/** 'сьогодні', 'завтра', 'вчора', 'через 13 днів', '4 дні тому'. */
export function relDay(date: string, today: string): string {
	const n = daysBetween(today, date);
	if (n === 0) return 'сьогодні';
	if (n === 1) return 'завтра';
	if (n === -1) return 'вчора';
	return n > 0 ? `через ${nDays(n)}` : `${nDays(-n)} тому`;
}

/** '1 день', '4 дні', '13 днів', '21 день'. */
export function nDays(n: number): string {
	return plural(n, 'день', 'дні', 'днів');
}
