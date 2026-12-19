// Запити до таблиці walk_schedule (тижневий графік: хто гуляє в який слот).
import { and, asc, eq } from 'drizzle-orm';
import type { Slot } from '../../walks/types';
import type { Person, ScheduleCell } from '../../walks/schedule';
import { db } from '../db';
import { users, walkSchedule } from '../db/schema';

/** Усі акаунти за зростанням id; name — display_name. */
export async function people(): Promise<Person[]> {
	return db.select({ id: users.id, name: users.displayName }).from(users).orderBy(asc(users.id));
}

/** Призначені клітинки; нічиїх у списку немає. */
export async function scheduleCells(): Promise<ScheduleCell[]> {
	const rows = await db.select().from(walkSchedule).orderBy(asc(walkSchedule.weekday), asc(walkSchedule.slot));
	// Перевірка в базі гарантує slot 0–2.
	return rows.map((r) => ({ weekday: r.weekday, slot: r.slot as Slot, userId: r.userId }));
}

/** Призначає клітинку людині (створює або замінює). false, якщо такої людини немає; тоді нічого не змінюється. */
export async function setScheduleCell(cell: ScheduleCell): Promise<boolean> {
	try {
		await db
			.insert(walkSchedule)
			.values(cell)
			.onConflictDoUpdate({ target: [walkSchedule.weekday, walkSchedule.slot], set: { userId: cell.userId } });
		return true;
	} catch (e) {
		if (isForeignKeyViolation(e)) return false;
		throw e;
	}
}

/** Власник клітинки або null. */
export async function scheduleOwner(weekday: number, slot: Slot): Promise<Person | null> {
	const [row] = await db
		.select({ id: users.id, name: users.displayName })
		.from(walkSchedule)
		.innerJoin(users, eq(users.id, walkSchedule.userId))
		.where(and(eq(walkSchedule.weekday, weekday), eq(walkSchedule.slot, slot)));
	return row ?? null;
}

// Drizzle може загорнути помилку драйвера; код PostgreSQL тоді лежить у cause.
function isForeignKeyViolation(e: unknown): boolean {
	for (let err = e as { code?: string; cause?: unknown } | undefined; err; err = err.cause as typeof err) {
		if (err.code === '23503') return true;
	}
	return false;
}
