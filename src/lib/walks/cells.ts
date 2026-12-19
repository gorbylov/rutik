// Комірки дня на головній: прогулянки сьогодні й приблизний час наступних. Чиста функція.
import { expectedSlotMinutes, nextWalk } from './forecast';
import { atDogDayMinutes, dogDate } from './time';
import type { Settings, Slot, Walk } from './types';

export type DayCell = { kind: 'walk'; walk: Walk } | { kind: 'expected'; at: Date; slot: Slot } | { kind: 'none' };

const CELLS = 3;

/**
 * Прогулянки сьогоднішнього «собачого дня» по порядку, далі до трьох комірок:
 * спершу прогноз наступної прогулянки (той самий, що для нагадувань), потім звичний
 * час пізніших слотів. Якщо часів на сьогодні бракує, комірка порожня.
 */
export function dayCells(walks: Walk[], now: Date, s: Settings): DayCell[] {
	const today = dogDate(now, s);
	const cells: DayCell[] = walks
		.filter((walk) => dogDate(walk.walkedAt, s) === today)
		.sort((a, b) => a.walkedAt.getTime() - b.walkedAt.getTime() || a.id - b.id)
		.map((walk) => ({ kind: 'walk', walk }));

	const upcoming: { at: Date; slot: Slot }[] = [];
	const next = nextWalk(walks, now, s);
	if (next.dogDate === today) {
		upcoming.push({ at: next.at, slot: next.slot });
		for (let slot = next.slot + 1; slot < 3; slot++) {
			upcoming.push({ at: atDogDayMinutes(today, expectedSlotMinutes(slot as Slot, walks, now, s), s), slot: slot as Slot });
		}
	}
	while (cells.length < CELLS) {
		const e = upcoming.shift();
		cells.push(e ? { kind: 'expected', at: e.at, slot: e.slot } : { kind: 'none' });
	}
	return cells;
}
