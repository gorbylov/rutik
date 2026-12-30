// Запити до таблиць health_*. Кожна зміна блокує рядок серії й запам'ятовує, як було, для «Скасувати».
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Change } from '../../health/edit';
import { clockOf, localNow } from '../../health/dates';
import { findOccurrence } from '../../health/recurrence';
import type { Dose, Key, Occurrence, Series, SeriesInput } from '../../health/types';
import { localToUtc } from '../../walks/time';
import { config } from '../config';
import { db } from '../db';
import { healthDoses, healthItems, healthOverrides, healthRemindersSent, users } from '../db/schema';
import { putBack, remember, take, type Stored, type UndoEntry } from './undo';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type NewSeries = Omit<Series, 'id'> & { id?: number };

/** Мить як місцеві 'YYYY-MM-DDTHH:MM'. */
const toLocal = (ts: Date) => clockOf(localNow(ts, config.settings.tz));

/** Мить для місцевого часу: відома точна з тією самою хвилиною, інакше початок хвилини. */
function toInstant(local: string, ...known: (Date | undefined)[]): Date {
	const exact = known.find((ts) => ts && toLocal(ts) === local);
	if (exact) return exact;
	const [y, m, d, h, min] = local.split(/[-T:]/).map(Number);
	return localToUtc(y, m, d, h, min, config.settings.tz);
}

// ——— Читання ———

/** Серії з ids (без ids — усі) і те з бази, чого Series не показує, крім позначок нагадувань. */
async function read(tx: Tx, ids?: number[]): Promise<{ series: Series[]; stored: Stored }> {
	const items = await tx.select().from(healthItems).where(ids && inArray(healthItems.id, ids)).orderBy(asc(healthItems.id));
	const overrides = await tx
		.select()
		.from(healthOverrides)
		.where(ids && inArray(healthOverrides.itemId, ids))
		.orderBy(asc(healthOverrides.itemId), asc(healthOverrides.keyDate), asc(healthOverrides.keyIdx));
	const rows = await tx
		.select({ dose: healthDoses, userName: users.displayName })
		.from(healthDoses)
		.innerJoin(users, eq(users.id, healthDoses.userId))
		.where(ids && inArray(healthDoses.itemId, ids))
		.orderBy(asc(healthDoses.itemId), asc(healthDoses.keyDate), asc(healthDoses.keyIdx));
	const doses = rows.map((r) => ({ ...r.dose, userName: r.userName }));
	const series = items.map((i): Series => ({
		id: i.id,
		kind: i.kind,
		title: i.title,
		note: i.note,
		start: i.startDate,
		times: i.times,
		rec: i.rec,
		notify: i.notify,
		activeFrom: i.activeFrom,
		createdAt: toLocal(i.createdAt),
		continuedAt: i.continuedAt,
		overrides: overrides.filter((x) => x.itemId === i.id).map(({ itemId: _, ...x }) => x),
		doses: doses.filter((d) => d.itemId === i.id).map((d): Dose => ({
			keyDate: d.keyDate, keyIdx: d.keyIdx, givenDate: d.givenDate, givenAt: toLocal(d.createdAt),
			userId: d.userId, userName: d.userName, note: d.note
		}))
	}));
	return { series, stored: { items, doses, marks: [] } };
}

/** Три запити мають бачити той самий стан, навіть якщо хтось саме ділить серію. */
async function snapshot(ids?: number[]): Promise<Series[]> {
	return db.transaction(async (tx) => (await read(tx, ids)).series, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export async function listSeries(): Promise<Series[]> {
	return snapshot();
}

export async function getSeries(id: number): Promise<Series | null> {
	return (await snapshot([id]))[0] ?? null;
}

// ——— Запис ———

/**
 * Зміни тих самих серій стають у чергу. Повертає заблоковані: кого немає серед них, ту серію чіпати не можна,
 * навіть якщо наступний запит її вже бачить.
 */
async function lock(tx: Tx, ids: number[]): Promise<{ id: number }[]> {
	return tx.select({ id: healthItems.id }).from(healthItems).where(inArray(healthItems.id, ids)).orderBy(asc(healthItems.id)).for('update');
}

const itemValues = (s: NewSeries, createdAt: Date, updatedAt: Date) => ({
	id: s.id,
	kind: s.kind,
	title: s.title,
	note: s.note,
	startDate: s.start,
	times: s.times,
	rec: s.rec,
	notify: s.notify,
	activeFrom: s.activeFrom,
	continuedAt: s.continuedAt,
	createdAt,
	updatedAt
});

const doseContent = (userId: number, givenDate: string, note: string, givenAt: string) => JSON.stringify([userId, givenDate, note, givenAt]);

/**
 * Точні миті наявних записів. Зміна може переставити ключі чи віддати запис новій серії, тож запис
 * впізнається за вмістом, а не за ключем.
 */
function doseStamps(old: Stored['doses'], now?: Date) {
	const stamps = new Map<string, Date[]>();
	for (const d of old) {
		const content = doseContent(d.userId, d.givenDate, d.note, toLocal(d.createdAt));
		stamps.set(content, [...(stamps.get(content) ?? []), d.createdAt]);
	}
	return (d: Dose) => toInstant(d.givenAt, stamps.get(doseContent(d.userId, d.givenDate, d.note, d.givenAt))?.shift(), now);
}

async function insertChildren(tx: Tx, itemId: number, s: NewSeries, stamp: (d: Dose) => Date): Promise<void> {
	if (s.overrides.length) await tx.insert(healthOverrides).values(s.overrides.map((x) => ({ ...x, itemId })));
	if (s.doses.length) {
		await tx.insert(healthDoses).values(s.doses.map((d) => ({
			itemId, keyDate: d.keyDate, keyIdx: d.keyIdx, givenDate: d.givenDate, userId: d.userId, note: d.note, createdAt: stamp(d)
		})));
	}
}

/** Застосовує Change до заблокованої серії; повертає id нових серій. */
async function apply(tx: Tx, id: number, change: Change, stored: Stored, now: Date): Promise<number[]> {
	const [old] = stored.items;
	// Нового запису (щойно «дано») серед наявних немає: його мить — now.
	const stamp = doseStamps(stored.doses, now);
	const { update } = change;
	if (update) {
		await tx.update(healthItems).set(itemValues(update, toInstant(update.createdAt, old.createdAt), now)).where(eq(healthItems.id, id));
		// Ключі могли помінятися місцями, тому записи й винятки переписуються цілком.
		await tx.delete(healthOverrides).where(eq(healthOverrides.itemId, id));
		await tx.delete(healthDoses).where(eq(healthDoses.itemId, id));
		await insertChildren(tx, id, update, stamp);
	}
	const added: number[] = [];
	for (const s of change.insert) {
		const [row] = await tx.insert(healthItems).values(itemValues(s, toInstant(s.createdAt, old.createdAt, now), now)).returning({ id: healthItems.id });
		await insertChildren(tx, row.id, s, stamp);
		added.push(row.id);
	}
	if (change.remove) await tx.delete(healthItems).where(eq(healthItems.id, id));
	return added;
}

export async function createSeries(f: SeriesInput, now: Date): Promise<{ id: number; undoId: string }> {
	const { id, after } = await db.transaction(async (tx) => {
		const s: NewSeries = { ...f, activeFrom: null, createdAt: toLocal(now), continuedAt: null, overrides: [], doses: [] };
		const [row] = await tx.insert(healthItems).values(itemValues(s, now, now)).returning({ id: healthItems.id });
		return { id: row.id, after: (await read(tx, [row.id])).series };
	});
	return { id, undoId: remember({ ids: [id], before: [], after, stored: { items: [], doses: [], marks: [] } }, now) };
}

/** Блокує серію (select … for update), викликає fn, застосовує Change. gone: серії немає або fn повернула null. */
export async function mutate(id: number, now: Date, fn: (s: Series) => Change | null): Promise<{ ok: true; undoId: string } | { ok: false }> {
	const r = await write(id, now, fn);
	return r ? { ok: true, undoId: r.undoId } : { ok: false };
}

/** Те саме, що mutate, але віддає й серії, якими вони стали після запису. */
async function write(id: number, now: Date, fn: (s: Series) => Change | null): Promise<{ undoId: string; after: Series[] } | null> {
	const entry = await db.transaction(async (tx) => {
		if (!(await lock(tx, [id])).length) return null;
		const { series: before, stored } = await read(tx, [id]);
		const change = before[0] && fn(before[0]);
		if (!change) return null;
		stored.marks = await tx.select().from(healthRemindersSent).where(eq(healthRemindersSent.itemId, id));
		const ids = [id, ...(await apply(tx, id, change, stored, now))];
		return { ids, before, after: (await read(tx, ids)).series, stored };
	});
	return entry && { undoId: remember(entry, now), after: entry.after };
}

/** series і occurrence — стан, який щойно записано. */
export type GiveResult = { status: 'given'; undoId: string; series: Series; occurrence: Occurrence } | { status: 'already'; dose: Dose } | { status: 'gone' };

/** Записує «дано». Серію блокує mutate, тож запис не потрапить у серію, яку саме ділять. */
export async function giveDose(key: Key, a: { userId: number; givenDate: string; note: string; now: Date }): Promise<GiveResult> {
	let given: Dose | null = null;
	const r = await write(key.seriesId, a.now, (s) => {
		const o = findOccurrence(s, key);
		if (!o) return null;
		if (o.dose) {
			given = o.dose;
			return null;
		}
		// Ім'я в базу не пишеться: його дає таблиця users.
		const dose: Dose = { keyDate: key.keyDate, keyIdx: key.keyIdx, givenDate: a.givenDate, givenAt: toLocal(a.now), userId: a.userId, userName: '', note: a.note };
		return { update: { ...s, doses: [...s.doses, dose] }, insert: [], remove: false };
	});
	if (r) {
		const series = r.after.find((s) => s.id === key.seriesId)!;
		return { status: 'given', undoId: r.undoId, series, occurrence: findOccurrence(series, key)! };
	}
	return given ? { status: 'already', dose: given } : { status: 'gone' };
}

export async function removeDose(key: Key, now: Date): Promise<{ ok: true; undoId: string } | { ok: false }> {
	return mutate(key.seriesId, now, (s) => {
		const doses = s.doses.filter((d) => d.keyDate !== key.keyDate || d.keyIdx !== key.keyIdx);
		return doses.length === s.doses.length ? null : { update: { ...s, doses }, insert: [], remove: false };
	});
}

/** false: запису для скасування немає, минула хвилина або серію відтоді змінили. */
export async function undo(undoId: string, now: Date): Promise<boolean> {
	const e = take(undoId, now);
	if (!e) return false;
	try {
		return await db.transaction((tx) => restore(tx, e));
	} catch (error) {
		putBack(undoId, e);
		throw error;
	}
}

/**
 * Рядки серій, що лишилися, не видаляються: на їхньому замку можуть чекати інші. Тож і позначки нагадувань
 * (разом із поставленими після зміни) лишаються на місці; видаленій серії повертаються збережені.
 */
async function restore(tx: Tx, e: UndoEntry): Promise<boolean> {
	const locked = new Set((await lock(tx, e.ids)).map((r) => r.id));
	const { series: current } = await read(tx, e.ids);
	// Серію, якої не заблоковано, чіпати не можна, навіть якщо читання вже її бачить.
	if (e.after.some((s) => !locked.has(s.id))) return false;
	if (JSON.stringify(current) !== JSON.stringify(e.after)) return false;
	const added = e.ids.filter((id) => !e.before.some((s) => s.id === id));
	if (added.length) await tx.delete(healthItems).where(inArray(healthItems.id, added));
	const stamp = doseStamps(e.stored.doses);
	for (const s of e.before) {
		const old = e.stored.items.find((i) => i.id === s.id)!;
		const values = itemValues(s, old.createdAt, old.updatedAt);
		if (locked.has(s.id)) {
			await tx.update(healthItems).set(values).where(eq(healthItems.id, s.id));
			await tx.delete(healthOverrides).where(eq(healthOverrides.itemId, s.id));
			await tx.delete(healthDoses).where(eq(healthDoses.itemId, s.id));
		} else {
			await tx.insert(healthItems).values(values);
			const marks = e.stored.marks.filter((m) => m.itemId === s.id);
			if (marks.length) await tx.insert(healthRemindersSent).values(marks);
		}
		await insertChildren(tx, s.id, s, stamp);
	}
	return true;
}

// ——— Нагадування ———

/**
 * true, якщо позначку поставлено вперше. false і тоді, коли серії вже немає, або це нагадування про той самий час
 * уже позначене під іншим ключем: зміна серії могла перенумерувати години.
 */
export async function markHealthReminder(r: Key & { dueAt: string; reminder: string }, now: Date): Promise<boolean> {
	return db.transaction(async (tx) => {
		if (!(await lock(tx, [r.seriesId])).length) return false;
		const sent = await tx
			.select({ itemId: healthRemindersSent.itemId })
			.from(healthRemindersSent)
			.where(and(eq(healthRemindersSent.itemId, r.seriesId), eq(healthRemindersSent.dueAt, r.dueAt), eq(healthRemindersSent.reminder, r.reminder)))
			.limit(1);
		if (sent.length) return false;
		await tx
			.insert(healthRemindersSent)
			.values({ itemId: r.seriesId, keyDate: r.keyDate, keyIdx: r.keyIdx, dueAt: r.dueAt, reminder: r.reminder, sentAt: now });
		return true;
	});
}
