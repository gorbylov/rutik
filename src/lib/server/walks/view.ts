import { fmtTime, toLocalInput } from '../../walks/time';
import type { Settings, Slot } from '../../walks/types';
import type { Place } from '../../walks/accidents';
import type { DayCell } from '../../walks/cells';
import type { AccidentRow } from '../accidents/repo';
import type { WalkRow } from './repo';

/** Прогулянка в тому вигляді, у якому її отримує сторінка. */
export type WalkView = {
	id: number;
	time: string; // HH:MM у поясі застосунку
	userName: string;
	peeCount: number;
	pooCount: number;
	localInput: string; // значення для <input type="datetime-local">
};

export function toView(row: WalkRow, s: Settings): WalkView {
	return {
		id: row.id,
		time: fmtTime(row.walkedAt, s.tz),
		userName: row.userName,
		peeCount: row.peeCount,
		pooCount: row.pooCount,
		localInput: toLocalInput(row.walkedAt, s.tz)
	};
}

/** Домашній запис у тому вигляді, у якому його отримує сторінка. */
export type AccidentView = {
	id: number;
	time: string;
	userName: string;
	place: Place;
	peeCount: number;
	pooCount: number;
	localInput: string;
};

export function toAccidentView(row: AccidentRow, s: Settings): AccidentView {
	return {
		id: row.id,
		time: fmtTime(row.happenedAt, s.tz),
		userName: row.userName,
		place: row.place,
		peeCount: row.peeCount,
		pooCount: row.pooCount,
		localInput: toLocalInput(row.happenedAt, s.tz)
	};
}

/** Комірка дня на головній. at — ISO, щоб сторінка сама бачила запізнення. */
export type CellView =
	| { kind: 'walk'; walk: WalkView }
	| { kind: 'expected'; at: string; time: string; who: string | null; mine: boolean }
	| { kind: 'none' };

/**
 * rows: рядки прогулянок за id (DayCell несе Walk без імені того, хто гуляв).
 * who: чия черга в слоті; null, якщо клітинка нічия.
 */
export function toCellView(
	cell: DayCell, rows: Map<number, WalkRow>, s: Settings,
	who: (slot: Slot) => { name: string; mine: boolean } | null
): CellView {
	if (cell.kind === 'walk') return { kind: 'walk', walk: toView(rows.get(cell.walk.id)!, s) };
	if (cell.kind === 'expected') {
		const w = who(cell.slot);
		return { kind: 'expected', at: cell.at.toISOString(), time: fmtTime(cell.at, s.tz), who: w?.name ?? null, mine: w?.mine ?? false };
	}
	return cell;
}

/** Рядок історії: прогулянка або домашній запис. */
export type HistoryEntry = ({ kind: 'walk' } & WalkView) | ({ kind: 'accident' } & AccidentView);
