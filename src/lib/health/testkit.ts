// Заготовки для тестів розділу «Здоров'я».
import { linked } from './chain';
import type { Change } from './edit';
import type { Dose, LocalNow, Rec, Series } from './types';

/** Серія за замовчуванням: щомісячна таблетка без годин від 30 липня 2026. */
export function series(p: Partial<Series> = {}): Series {
	return {
		id: 1, kind: 'pill', title: 'Від кліщів', note: '', start: '2026-07-30', times: [], rec: rec(), notify: [0],
		activeFrom: null, createdAt: '2026-01-01T00:00', continuedAt: null, continuedBy: null, overrides: [], doses: [], ...p
	};
}

export function rec(p: Partial<Rec> = {}): Rec {
	return { freq: 'month', n: 1, weekdays: [], mode: 'date', end: { type: 'never' }, ...p };
}

/** at('2026-12-30T09:00') */
export function at(iso: string): LocalNow {
	const [date, time] = iso.split('T');
	const [h, m] = time.split(':').map(Number);
	return { date, min: h * 60 + m };
}

export function dose(keyDate: string, p: Partial<Dose> = {}): Dose {
	const givenDate = p.givenDate ?? keyDate;
	return { keyDate, keyIdx: 0, givenDate, givenAt: `${givenDate}T09:00`, userId: 1, userName: 'Юра', note: '', ...p };
}

/** Список серій після зміни серії id — те, що зробить база: нова серія отримує newId, посилання на видалену зникає. */
export function applied(list: Series[], id: number, c: Change, newId = Math.max(...list.map((s) => s.id)) + 1): Series[] {
	const plain = list.map(({ links: _, ...s }): Series => s);
	const changed = new Map([...(c.also ?? []), ...(c.update ? [c.update] : [])].map((s) => [s.id, s]));
	const [next] = c.insert;
	const kept = plain
		.filter((s) => !(c.remove && s.id === id))
		.map((s) => ({ ...(changed.get(s.id) ?? s) }))
		.map((s) => (next && s.id === id ? { ...s, continuedBy: newId } : c.remove && s.continuedBy === id ? { ...s, continuedBy: null } : s));
	return linked([...kept, ...c.insert.map((s) => ({ ...s, id: newId }))]);
}

/** Серії однієї зміни, з’єднані так, як їх віддасть база. */
export const changed = (c: Change, newId = 10): Series[] =>
	linked([
		...(c.update ? [c.insert.length ? { ...c.update, continuedBy: newId } : c.update] : []),
		...c.insert.map((s) => ({ ...s, id: newId }))
	]);
