// Тижневий графік «хто гуляє»: чисті правила без бази й часу. День тижня: 0 понеділок … 6 неділя.
import type { Slot } from './types';

export type Person = { id: number; name: string };
export type ScheduleCell = { weekday: number; slot: Slot; userId: number };

export const DAY_SHORT: readonly string[] = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];
export const DAY_FULL: readonly string[] = ['понеділок', 'вівторок', 'середа', 'четвер', 'п’ятниця', 'субота', 'неділя'];
export const SLOT_LABELS: readonly string[] = ['ранок', 'обід', 'вечір'];

/** 'YYYY-MM-DD' → 0 понеділок … 6 неділя. */
export function weekdayOf(date: string): number {
	const [y, m, d] = date.split('-').map(Number);
	return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Рядок, що точно є десятковим цілим; інакше null. */
function toInt(v: unknown): number | null {
	return typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : null;
}

// Межа integer у PostgreSQL: більше число дало б збій вставки (500) замість 400.
const MAX_USER_ID = 2147483647;

/** Поля форми → клітинка; null, якщо день не ціле 0–6, слот не ціле 0–2 або людина не ціле 1–2147483647. */
export function parseCell(weekday: unknown, slot: unknown, userId: unknown): ScheduleCell | null {
	const w = toInt(weekday);
	const s = toInt(slot);
	const u = toInt(userId);
	if (w === null || w > 6 || s === null || s > 2 || u === null || u < 1 || u > MAX_USER_ID) return null;
	return { weekday: w, slot: s as Slot, userId: u };
}

/** Кому передати клітинку: наступна людина за списком по колу; для нічиєї чи невідомої — перша; null для порожнього списку. */
export function nextPerson(people: Person[], currentId: number | null): Person | null {
	if (people.length === 0) return null;
	const i = people.findIndex((p) => p.id === currentId);
	return people[(i + 1) % people.length];
}

/** Власник клітинки очима того, хто дивиться; null, якщо клітинка нічия або людини немає у списку. */
export function whoOf(
	cells: ScheduleCell[], people: Person[], meId: number, weekday: number, slot: Slot
): { name: string; mine: boolean } | null {
	const cell = cells.find((c) => c.weekday === weekday && c.slot === slot);
	const person = cell && people.find((p) => p.id === cell.userId);
	return person ? { name: person.name, mine: person.id === meId } : null;
}

/** Чия наступна прогулянка. when: 'Ранок' | 'Обід' | 'Вечір', а якщо next.dogDate не сьогодні — 'Завтра, ранок' тощо. */
export function turnOf(
	cells: ScheduleCell[], people: Person[], meId: number,
	next: { slot: Slot; dogDate: string }, today: string
): { name: string; mine: boolean; when: string } | null {
	const who = whoOf(cells, people, meId, weekdayOf(next.dogDate), next.slot);
	if (!who) return null;
	const label = SLOT_LABELS[next.slot];
	const when = next.dogDate === today ? label[0].toUpperCase() + label.slice(1) : `Завтра, ${label}`;
	return { ...who, when };
}

/** Скільки клітинок у кожної людини зі списку (нуль теж), у порядку списку. */
export function weekTotals(cells: ScheduleCell[], people: Person[]): { id: number; name: string; count: number }[] {
	return people.map((p) => ({ id: p.id, name: p.name, count: cells.filter((c) => c.userId === p.id).length }));
}
