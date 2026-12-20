// Запити до таблиць тренування «Сам удома».
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Exit } from '../../training/types';
import { db } from '../db';
import { trainingChecks, trainingCues, trainingSessions, trainingState, users } from '../db/schema';

export type TrainingState = { stage: number; goalSec: number; cut: boolean; stageSince: Date };
export type SessionRow = { id: number; stage: number; userId: number; userName: string; startedAt: Date; exits: Exit[] };

/** Створює єдиний рядок стану, якщо його ще немає. */
async function ensureState(now: Date): Promise<void> {
	await db.insert(trainingState).values({ id: 1, stage: 0, goalSec: 14400, cut: false, stageSince: now }).onConflictDoNothing();
}

/** Стан тренування; першого разу створює рядок (етап 0, ціль 14400, stage_since = now). */
export async function getState(now: Date): Promise<TrainingState> {
	await ensureState(now);
	const [r] = await db.select().from(trainingState).where(eq(trainingState.id, 1));
	return { stage: r.stage, goalSec: r.goalSec, cut: r.cut, stageSince: r.stageSince };
}

/** Новий етап: stage, stage_since = now, cut = false; галочки нового етапу видаляються. */
export async function setStage(stage: number, now: Date): Promise<void> {
	await ensureState(now);
	await db.transaction(async (tx) => {
		await tx.update(trainingState).set({ stage, stageSince: now, cut: false }).where(eq(trainingState.id, 1));
		await tx.delete(trainingChecks).where(eq(trainingChecks.stage, stage));
	});
}

export async function setGoal(goalSec: number, now: Date): Promise<void> {
	await ensureState(now);
	await db.update(trainingState).set({ goalSec }).where(eq(trainingState.id, 1));
}

export async function setCut(on: boolean, now: Date): Promise<void> {
	await ensureState(now);
	await db.update(trainingState).set({ cut: on }).where(eq(trainingState.id, 1));
}

/** Зберігає сесію. Якщо client_id уже є — нічого не міняє і повертає created: false з id наявної. Нова сесія знімає cut. */
export async function saveSession(a: {
	clientId: string; stage: number; userId: number; startedAt: Date; endedAt: Date; exits: Exit[];
}): Promise<{ id: number; created: boolean }> {
	await ensureState(a.endedAt);
	return db.transaction(async (tx) => {
		const [row] = await tx
			.insert(trainingSessions)
			.values(a)
			.onConflictDoNothing({ target: trainingSessions.clientId })
			.returning({ id: trainingSessions.id });
		if (!row) {
			const [old] = await tx.select({ id: trainingSessions.id }).from(trainingSessions).where(eq(trainingSessions.clientId, a.clientId));
			return { id: old.id, created: false };
		}
		await tx.update(trainingState).set({ cut: false }).where(eq(trainingState.id, 1));
		return { id: row.id, created: true };
	});
}

/** Усі сесії від старих до нових (за started_at, потім id). */
export async function listSessions(): Promise<SessionRow[]> {
	return db
		.select({
			id: trainingSessions.id,
			stage: trainingSessions.stage,
			userId: trainingSessions.userId,
			userName: users.displayName,
			startedAt: trainingSessions.startedAt,
			exits: trainingSessions.exits
		})
		.from(trainingSessions)
		.innerJoin(users, eq(users.id, trainingSessions.userId))
		.orderBy(asc(trainingSessions.startedAt), asc(trainingSessions.id));
}

export async function deleteSession(id: number): Promise<boolean> {
	const rows = await db.delete(trainingSessions).where(eq(trainingSessions.id, id)).returning({ id: trainingSessions.id });
	return rows.length > 0;
}

/** Номери відмічених умов етапу, за зростанням. */
export async function checkedItems(stage: number): Promise<number[]> {
	const rows = await db.select({ item: trainingChecks.item }).from(trainingChecks).where(eq(trainingChecks.stage, stage)).orderBy(asc(trainingChecks.item));
	return rows.map((r) => r.item);
}

export async function setCheck(stage: number, item: number, on: boolean): Promise<void> {
	if (on) await db.insert(trainingChecks).values({ stage, item }).onConflictDoNothing();
	else await db.delete(trainingChecks).where(and(eq(trainingChecks.stage, stage), eq(trainingChecks.item, item)));
}

/** +1 до total дня і +1 до ok, якщо calm. */
export async function addCue(date: string, calm: boolean): Promise<void> {
	const ok = calm ? 1 : 0;
	await db
		.insert(trainingCues)
		.values({ localDate: date, ok, total: 1 })
		.onConflictDoUpdate({
			target: trainingCues.localDate,
			set: { ok: sql`${trainingCues.ok} + ${ok}`, total: sql`${trainingCues.total} + 1` }
		});
}

/** Останні limit днів із сигналами, від старих до нових. */
export async function recentCues(limit: number): Promise<{ date: string; ok: number; total: number }[]> {
	const rows = await db
		.select({ date: trainingCues.localDate, ok: trainingCues.ok, total: trainingCues.total })
		.from(trainingCues)
		.orderBy(desc(trainingCues.localDate))
		.limit(limit);
	return rows.reverse();
}
