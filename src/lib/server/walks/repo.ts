// Запити до таблиць walks і reminders_sent.
import { and, asc, desc, eq, gt, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import { addDays, dayStartMin, dogDate, dogDayStart } from '../../walks/time';
import { SLOT_NAMES, type Settings, type Slot, type Walk } from '../../walks/types';
import { accidentsBetween, type AccidentRow } from '../accidents/repo';
import { db } from '../db';
import { homeAccidents, remindersSent, users, walks } from '../db/schema';

export type WalkRow = Walk & { userName: string };

/** Недопустимі значення від користувача; сторінка відповідає на це кодом 400. */
export class WalkInputError extends Error {}

export const MAX_COUNT = 9;
export const DAYS_PER_PAGE = 7;
const DOUBLE_TAP_MS = 60_000;
const RECENT_DAYS = 15;

function count(value: unknown): number {
	const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d$/.test(value) ? +value : NaN;
	if (!Number.isInteger(n) || n < 0 || n > MAX_COUNT) throw new WalkInputError('Кількість має бути від 0 до 9.');
	return n;
}

export function validateCounts(pee: unknown, poo: unknown): { peeCount: number; pooCount: number } {
	return { peeCount: count(pee), pooCount: count(poo) };
}

const walkColumns = {
	id: walks.id, walkedAt: walks.walkedAt, userId: walks.userId,
	peeCount: walks.peeCount, pooCount: walks.pooCount, createdAt: walks.createdAt
};
const rowColumns = { ...walkColumns, userName: users.displayName };

/** Записує прогулянку з часом now. Повторний запис тієї ж людини протягом 60 секунд повертає перший. */
export async function createWalk(a: {
	userId: number; peeCount: number; pooCount: number; now: Date;
}): Promise<{ walk: Walk; created: boolean }> {
	validateCounts(a.peeCount, a.pooCount);
	return db.transaction(async (tx) => {
		// Два одночасні натиски однієї людини стають у чергу.
		await tx.execute(sql`select pg_advisory_xact_lock(${a.userId})`);
		const [recent] = await tx
			.select(walkColumns)
			.from(walks)
			.where(and(eq(walks.userId, a.userId), gt(walks.createdAt, new Date(a.now.getTime() - DOUBLE_TAP_MS)), lte(walks.createdAt, a.now)))
			.orderBy(desc(walks.createdAt))
			.limit(1);
		if (recent) return { walk: recent, created: false };
		const [walk] = await tx
			.insert(walks)
			.values({ walkedAt: a.now, userId: a.userId, peeCount: a.peeCount, pooCount: a.pooCount, createdAt: a.now, updatedAt: a.now })
			.returning(walkColumns);
		return { walk, created: true };
	});
}

/** false, якщо запису вже немає. */
export async function updateWalk(
	id: number, a: { walkedAt: Date; peeCount: number; pooCount: number; now: Date }
): Promise<boolean> {
	validateCounts(a.peeCount, a.pooCount);
	if (Number.isNaN(a.walkedAt.getTime())) throw new WalkInputError('Вкажіть дату й час прогулянки.');
	if (a.walkedAt.getTime() > a.now.getTime() + 60_000) throw new WalkInputError('Час прогулянки не може бути в майбутньому.');
	const rows = await db
		.update(walks)
		.set({ walkedAt: a.walkedAt, peeCount: a.peeCount, pooCount: a.pooCount, updatedAt: a.now })
		.where(eq(walks.id, id))
		.returning({ id: walks.id });
	return rows.length > 0;
}

export async function deleteWalk(id: number): Promise<boolean> {
	const rows = await db.delete(walks).where(eq(walks.id, id)).returning({ id: walks.id });
	return rows.length > 0;
}

/** Прогулянки від початку «собачого дня» 15 днів тому, за зростанням часу. */
export async function recentWalks(now: Date, s: Settings): Promise<WalkRow[]> {
	const from = dogDayStart(addDays(dogDate(now, s), -RECENT_DAYS), s);
	return db
		.select(rowColumns)
		.from(walks)
		.innerJoin(users, eq(users.id, walks.userId))
		.where(gte(walks.walkedAt, from))
		.orderBy(asc(walks.walkedAt), asc(walks.id));
}

/** Час останнього «пісь» будь-де: на прогулянці чи вдома. */
export async function lastPeeAt(): Promise<Date | null> {
	const [[walk], [accident]] = await Promise.all([
		db.select({ at: walks.walkedAt }).from(walks).where(gt(walks.peeCount, 0)).orderBy(desc(walks.walkedAt)).limit(1),
		db.select({ at: homeAccidents.happenedAt }).from(homeAccidents).where(gt(homeAccidents.peeCount, 0)).orderBy(desc(homeAccidents.happenedAt)).limit(1)
	]);
	if (!walk || !accident) return walk?.at ?? accident?.at ?? null;
	return walk.at > accident.at ? walk.at : accident.at;
}

/** Сторінка історії: 7 «собачих днів» із прогулянками чи домашніми записами, від найновіших. */
export async function historyPage(
	page: number, s: Settings
): Promise<{ days: { dogDate: string; walks: WalkRow[]; accidents: AccidentRow[] }[]; page: number; pages: number }> {
	// Зсув, після якого календарна дата місцевого часу дорівнює даті «собачого дня».
	const start = dayStartMin(s);
	const shiftMin = start > s.slotDefaults[2] ? start - 1440 : start;
	const dateRows = await db.execute<{ d: string }>(sql`
		select to_char(((walked_at at time zone ${s.tz}) - make_interval(mins => ${shiftMin}))::date, 'YYYY-MM-DD') as d from walks
		union
		select to_char(((happened_at at time zone ${s.tz}) - make_interval(mins => ${shiftMin}))::date, 'YYYY-MM-DD') as d from home_accidents
		order by d desc`);
	const dates = [...dateRows].map((r) => r.d);
	const pages = Math.max(1, Math.ceil(dates.length / DAYS_PER_PAGE));
	const current = Math.min(Math.max(Number.isFinite(page) ? Math.trunc(page) : 0, 0), pages - 1);
	const shown = dates.slice(current * DAYS_PER_PAGE, (current + 1) * DAYS_PER_PAGE);
	if (shown.length === 0) return { days: [], page: 0, pages: 1 };

	const from = dogDayStart(shown[shown.length - 1], s);
	const to = dogDayStart(addDays(shown[0], 1), s);
	const [rows, accidents] = await Promise.all([
		db
			.select(rowColumns)
			.from(walks)
			.innerJoin(users, eq(users.id, walks.userId))
			.where(and(gte(walks.walkedAt, from), lt(walks.walkedAt, to)))
			.orderBy(desc(walks.walkedAt), desc(walks.id)),
		accidentsBetween(from, to)
	]);
	const byDate = new Map(shown.map((d) => [d, { dogDate: d, walks: [] as WalkRow[], accidents: [] as AccidentRow[] }]));
	for (const row of rows) byDate.get(dogDate(row.walkedAt, s))?.walks.push(row);
	// accidentsBetween дає зростання часу; в історії найновіші зверху.
	for (const row of accidents.reverse()) byDate.get(dogDate(row.happenedAt, s))?.accidents.push(row);
	return {
		days: [...byDate.values()].filter((d) => d.walks.length + d.accidents.length > 0),
		page: current,
		pages
	};
}

/** Ключі вже надісланих (або свідомо пропущених) нагадувань: `${dogDate}:${slot}`. */
export async function sentReminderKeys(dogDates: string[]): Promise<Set<string>> {
	if (dogDates.length === 0) return new Set();
	const rows = await db.select().from(remindersSent).where(inArray(remindersSent.localDate, dogDates));
	return new Set(rows.map((r) => `${r.localDate}:${SLOT_NAMES.indexOf(r.slot as (typeof SLOT_NAMES)[number])}`));
}

/** false, якщо для цього дня і слота нагадування вже позначене. */
export async function markReminderSent(date: string, slot: Slot, now: Date): Promise<boolean> {
	const rows = await db
		.insert(remindersSent)
		.values({ localDate: date, slot: SLOT_NAMES[slot], sentAt: now })
		.onConflictDoNothing()
		.returning({ slot: remindersSent.slot });
	return rows.length > 0;
}
