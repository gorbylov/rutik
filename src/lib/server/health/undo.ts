// «Скасувати»: пам'ять процесу. Застосунок працює одним контейнером; після перезапуску скасувати вже нема чого.
import { randomUUID } from 'node:crypto';
import type { Series } from '../../health/types';
import type { healthDoses, healthItems, healthRemindersSent } from '../db/schema';

/** Те з бази, чого Series не показує: точні миті й позначки надісланих нагадувань. */
export type Stored = {
	items: (typeof healthItems.$inferSelect)[];
	doses: (typeof healthDoses.$inferSelect & { userName: string })[];
	marks: (typeof healthRemindersSent.$inferSelect)[];
};
export type UndoEntry = {
	/** Серії, яких торкнулася зміна, разом із новими. */
	ids: number[];
	before: Series[];
	after: Series[];
	/** Стан before. */
	stored: Stored;
	/** Серія, яку продовжувала видалена: посилання зникло разом із видаленою. */
	linkedFrom: number | null;
	at: number;
};

const TTL_MS = 60_000;
const MAX_ENTRIES = 50;
const entries = new Map<string, UndoEntry>();

/** Випадковий id запису; понад 50 записів найстаріший забувається. */
export function remember(e: Omit<UndoEntry, 'at'>, now: Date): string {
	const id = randomUUID();
	keep(id, { ...e, at: now.getTime() });
	return id;
}

function keep(id: string, e: UndoEntry): void {
	entries.set(id, e);
	if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);
}

/** Повертає виданий запис зі старим часом: скасування не вдалося, можна спробувати ще. */
export function putBack(undoId: string, e: UndoEntry): void {
	keep(undoId, e);
}

/** Видається один раз і лише протягом 60 секунд. */
export function take(undoId: string, now: Date): UndoEntry | null {
	const e = entries.get(undoId);
	entries.delete(undoId);
	return e && now.getTime() - e.at <= TTL_MS ? e : null;
}
