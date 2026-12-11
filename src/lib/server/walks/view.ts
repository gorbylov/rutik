import { fmtTime, toLocalInput } from '../../walks/time';
import type { Settings } from '../../walks/types';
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
