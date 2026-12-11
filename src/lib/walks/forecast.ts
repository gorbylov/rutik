// Прогноз наступної прогулянки і рішення про нагадування. Чисті функції.
import { MIN, addDays, atDogDayMinutes, dogDate, dogDayStart, isQuiet, minutesIntoDogDay, slotOf } from './time';
import type { Settings, Slot, Walk } from './types';

const HISTORY_DAYS = 14;
const MIN_HISTORY_DAYS = 5;
const MIN_GAP_AFTER_WALK = 120 * MIN;

/** Очікуваний час слота в хвилинах від місцевої опівночі: медіана перших прогулянок слота за 14 днів. */
export function expectedSlotMinutes(slot: Slot, walks: Walk[], now: Date, s: Settings): number {
	const today = dogDate(now, s);
	const from = addDays(today, -HISTORY_DAYS);
	const firsts = new Map<string, number>();
	for (const walk of walks) {
		const date = dogDate(walk.walkedAt, s);
		if (date < from || date >= today || slotOf(walk.walkedAt, s) !== slot) continue;
		const minutes = minutesIntoDogDay(walk.walkedAt, s);
		const known = firsts.get(date);
		if (known === undefined || minutes < known) firsts.set(date, minutes);
	}
	if (firsts.size < MIN_HISTORY_DAYS) return s.slotDefaults[slot];
	const values = [...firsts.values()].sort((a, b) => a - b);
	const mid = values.length >> 1;
	return values.length % 2 ? values[mid] : Math.round((values[mid - 1] + values[mid]) / 2);
}

function lastWalk(walks: Walk[]): Walk | null {
	let last: Walk | null = null;
	for (const walk of walks) if (!last || walk.walkedAt > last.walkedAt) last = walk;
	return last;
}

export function nextWalk(walks: Walk[], now: Date, s: Settings): { at: Date; slot: Slot; dogDate: string } {
	const today = dogDate(now, s);
	const nowMin = minutesIntoDogDay(now, s);
	const expected = ([0, 1, 2] as Slot[]).map((slot) => expectedSlotMinutes(slot, walks, now, s));

	const done = new Set<Slot>();
	for (const walk of walks) if (dogDate(walk.walkedAt, s) === today) done.add(slotOf(walk.walkedAt, s));
	const lastSlot = done.size ? Math.max(...done) : -1;

	let date = addDays(today, 1);
	let slot: Slot = 0;
	for (let i = lastSlot + 1; i < 3; i++) {
		if (done.has(i as Slot)) continue;
		if (i < 2 && nowMin >= expected[i + 1]) continue; // слот пропущено
		date = today;
		slot = i as Slot;
		break;
	}

	let at = atDogDayMinutes(date, expected[slot], s).getTime();
	const last = lastWalk(walks);
	if (last) {
		const grace = s.graceMin * MIN;
		if (last.peeCount === 0 || last.pooCount === 0) {
			const shifted = Math.min(at, Math.max(at - s.shiftMin * MIN, last.walkedAt.getTime() + MIN_GAP_AFTER_WALK));
			// Зсув не має заводити нагадування в тихі години: тоді воно б мовчки зникло.
			if (!isQuiet(new Date(shifted + grace), s) || isQuiet(new Date(at + grace), s)) at = shifted;
		}
		// Межа найдовшої перерви діє лише в межах того ж «собачого дня», що й слот:
		// учорашня межа не може зробити сьогоднішню ранкову прогулянку простроченою ще вночі.
		const cap = last.walkedAt.getTime() + s.maxIntervalMin * MIN;
		if (cap < at && cap >= dogDayStart(date, s).getTime() && !isQuiet(new Date(cap), s)) at = cap;
	}
	return { at: new Date(at), slot, dogDate: date };
}

/** Чи час нагадувати. send: false означає «записати ключ, але промовчати»: тихі години або на момент строку, або зараз. */
export function decideReminder(
	walks: Walk[], sentKeys: Set<string>, now: Date, s: Settings
): { key: string; dogDate: string; slot: Slot; send: boolean } | null {
	const next = nextWalk(walks, now, s);
	const key = `${next.dogDate}:${next.slot}`;
	const due = new Date(next.at.getTime() + s.graceMin * MIN);
	if (now < due || sentKeys.has(key)) return null;
	return { key, dogDate: next.dogDate, slot: next.slot, send: !isQuiet(due, s) && !isQuiet(now, s) };
}
