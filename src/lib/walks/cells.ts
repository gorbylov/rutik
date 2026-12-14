// Комірки дня на головній: прогулянки сьогодні й приблизний час наступних. Чиста функція.
import { expectedSlotMinutes, nextWalk } from './forecast';
import { atDogDayMinutes, dogDate } from './time';
import type { Settings, Slot, Walk } from './types';

export type DayCell = { kind: 'walk'; walk: Walk } | { kind: 'expected'; at: Date } | { kind: 'none' };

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

	const upcoming: Date[] = [];
	const next = nextWalk(walks, now, s);
	if (next.dogDate === today) {
		upcoming.push(next.at);
		for (let slot = next.slot + 1; slot < 3; slot++) {
			upcoming.push(atDogDayMinutes(today, expectedSlotMinutes(slot as Slot, walks, now, s), s));
		}
	}
	while (cells.length < CELLS) {
		const at = upcoming.shift();
		cells.push(at ? { kind: 'expected', at } : { kind: 'none' });
	}
	return cells;
}
