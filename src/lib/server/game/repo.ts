// Запити до таблиці game_scores (рекорди міні-гри).
import { asc, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db';
import { gameScores, users } from '../db/schema';

export type ScoreRow = { userId: number; name: string; best: number };

const MAX_SCORE = 9999;

/** Рахунок — ціле число 0–9999, інакше null. */
export function parseScore(raw: unknown): number | null {
	return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= MAX_SCORE ? raw : null;
}

/**
 * Записує гру: рахує її і, якщо рахунок вищий за рекорд, оновлює рекорд з часом now.
 * Перша гра з нулем створює рядок, але новим рекордом не є.
 */
export async function recordGame(userId: number, score: number, now: Date): Promise<{ newBest: boolean }> {
	return db.transaction(async (tx) => {
		// Дві одночасні гри однієї людини стають у чергу.
		await tx.execute(sql`select pg_advisory_xact_lock(${userId})`);
		const [row] = await tx.select({ best: gameScores.best }).from(gameScores).where(eq(gameScores.userId, userId));
		if (!row) {
			await tx.insert(gameScores).values({ userId, best: score, bestAt: now, games: 1 });
			return { newBest: score > 0 };
		}
		const newBest = score > row.best;
		await tx
			.update(gameScores)
			.set(newBest ? { best: score, bestAt: now, games: sql`${gameScores.games} + 1` } : { games: sql`${gameScores.games} + 1` })
			.where(eq(gameScores.userId, userId));
		return { newBest };
	});
}

/** Лише ті, хто грав: від кращого рахунку; за рівності вище той, хто досяг його раніше. */
export async function scoreTable(): Promise<ScoreRow[]> {
	return db
		.select({ userId: gameScores.userId, name: users.displayName, best: gameScores.best })
		.from(gameScores)
		.innerJoin(users, eq(users.id, gameScores.userId))
		.orderBy(desc(gameScores.best), asc(gameScores.bestAt), asc(gameScores.userId));
}
