// Запити до таблиці home_accidents («сталося вдома»).
import { and, asc, desc, eq, gt, gte, lt, lte, sql } from 'drizzle-orm';
import { isPlace, type Accident, type Place } from '../../walks/accidents';
import { db } from '../db';
import { homeAccidents, users } from '../db/schema';
import { WalkInputError, validateCounts } from '../walks/repo';

export type AccidentRow = Accident & { userName: string };

const DOUBLE_TAP_MS = 60_000;

/** Місце з трьох дозволених і хоча б одна позначка. Кидає WalkInputError. */
export function validateAccident(place: unknown, pee: unknown, poo: unknown): { place: Place; peeCount: number; pooCount: number } {
	if (!isPlace(place)) throw new WalkInputError('Оберіть місце: підлога, диван або ліжко.');
	const counts = validateCounts(pee, poo);
	if (counts.peeCount + counts.pooCount < 1) throw new WalkInputError('Позначте, що саме сталося.');
	return { place, ...counts };
}

// У базі place — текст із перевіркою; звужуємо тип тут.
const columns = {
	id: homeAccidents.id, happenedAt: homeAccidents.happenedAt, userId: homeAccidents.userId,
	place: sql<Place>`${homeAccidents.place}`, peeCount: homeAccidents.peeCount, pooCount: homeAccidents.pooCount,
	createdAt: homeAccidents.createdAt
};

/**
 * Записує випадок із часом now. Повтором (подвійним дотиком) є лише такий самий запис тієї ж людини
 * протягом 60 секунд: те саме місце й ті самі лічильники. Інше місце чи інша кількість — це інший випадок.
 */
export async function createAccident(a: {
	userId: number; place: Place; peeCount: number; pooCount: number; now: Date;
}): Promise<{ accident: Accident; created: boolean }> {
	validateAccident(a.place, a.peeCount, a.pooCount);
	return db.transaction(async (tx) => {
		// Два одночасні натиски однієї людини стають у чергу.
		await tx.execute(sql`select pg_advisory_xact_lock(${a.userId})`);
		const [recent] = await tx
			.select(columns)
			.from(homeAccidents)
			.where(and(
				eq(homeAccidents.userId, a.userId),
				eq(homeAccidents.place, a.place),
				eq(homeAccidents.peeCount, a.peeCount),
				eq(homeAccidents.pooCount, a.pooCount),
				gt(homeAccidents.createdAt, new Date(a.now.getTime() - DOUBLE_TAP_MS)),
				lte(homeAccidents.createdAt, a.now)
			))
			.orderBy(desc(homeAccidents.createdAt))
			.limit(1);
		if (recent) return { accident: recent, created: false };
		const [accident] = await tx
			.insert(homeAccidents)
			.values({ happenedAt: a.now, userId: a.userId, place: a.place, peeCount: a.peeCount, pooCount: a.pooCount, createdAt: a.now, updatedAt: a.now })
			.returning(columns);
		return { accident, created: true };
	});
}

/** false, якщо запису вже немає. */
export async function updateAccident(
	id: number, a: { happenedAt: Date; place: Place; peeCount: number; pooCount: number; now: Date }
): Promise<boolean> {
	validateAccident(a.place, a.peeCount, a.pooCount);
	if (Number.isNaN(a.happenedAt.getTime())) throw new WalkInputError('Вкажіть дату й час.');
	if (a.happenedAt.getTime() > a.now.getTime() + 60_000) throw new WalkInputError('Час не може бути в майбутньому.');
	const rows = await db
		.update(homeAccidents)
		.set({ happenedAt: a.happenedAt, place: a.place, peeCount: a.peeCount, pooCount: a.pooCount, updatedAt: a.now })
		.where(eq(homeAccidents.id, id))
		.returning({ id: homeAccidents.id });
	return rows.length > 0;
}

export async function deleteAccident(id: number): Promise<boolean> {
	const rows = await db.delete(homeAccidents).where(eq(homeAccidents.id, id)).returning({ id: homeAccidents.id });
	return rows.length > 0;
}

/** Записи з from (включно) до to (не включно), за зростанням часу. */
export async function accidentsBetween(from: Date, to: Date): Promise<AccidentRow[]> {
	return db
		.select({ ...columns, userName: users.displayName })
		.from(homeAccidents)
		.innerJoin(users, eq(users.id, homeAccidents.userId))
		.where(and(gte(homeAccidents.happenedAt, from), lt(homeAccidents.happenedAt, to)))
		.orderBy(asc(homeAccidents.happenedAt), asc(homeAccidents.id));
}
