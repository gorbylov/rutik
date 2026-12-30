// Заготовки для тестів розділу «Здоров'я».
import type { Dose, LocalNow, Rec, Series } from './types';

/** Серія за замовчуванням: щомісячна таблетка без годин від 30 липня 2026. */
export function series(p: Partial<Series> = {}): Series {
	return {
		id: 1, kind: 'pill', title: 'Від кліщів', note: '', start: '2026-07-30', times: [], rec: rec(), notify: [0],
		activeFrom: null, createdAt: '2026-01-01T00:00', continuedAt: null, overrides: [], doses: [], ...p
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
