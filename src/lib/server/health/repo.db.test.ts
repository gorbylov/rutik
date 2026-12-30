import { sql } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { editSeries } from '../../health/edit';
import { findOccurrence } from '../../health/recurrence';
import { at, rec } from '../../health/testkit';
import type { Key, SeriesInput } from '../../health/types';
import { db } from '../db';
import {
	createSeries, getSeries, giveDose, listSeries, markHealthReminder, mutate, removeDose, undo, type GiveResult
} from './repo';
import { remember, take } from './undo';

let yuriy: number;
let olena: number;
beforeEach(async () => {
	await resetDb();
	yuriy = await addUser('yuriy@example.com', 'Юрій');
	olena = await addUser('olena@example.com', 'Олена');
});

const NOW = new Date('2026-12-30T07:00:00Z'); // 09:00 у Києві
const later = (ms: number) => new Date(NOW.getTime() + ms);
const tick: SeriesInput = { kind: 'pill', title: 'Від кліщів', note: '', start: '2026-12-26', times: [], rec: rec({ freq: 'month' }), notify: [0] };
const key = (seriesId: number, keyDate = '2026-12-26'): Key => ({ seriesId, keyDate, keyIdx: 0 });
const give = (k: Key, userId: number, now = NOW) => giveDose(k, { userId, givenDate: '2026-12-30', note: '', now });
const undoIdOf = (r: unknown) => (r as { undoId: string }).undoId;
const removeAll = () => ({ update: null, insert: [], remove: true });

/** Точні миті записів у базі, яких Series (лише хвилини) не показує. */
async function doseStamps(): Promise<string[]> {
	const rows = await db.execute<{ t: string }>(sql`select extract(epoch from created_at)::numeric(20,3)::text as t from health_doses order by key_date, key_idx`);
	return [...rows].map((r) => r.t);
}
const epoch = (d: Date) => (d.getTime() / 1000).toFixed(3);

test('a created series round-trips with the local creation time', async () => {
	const { id } = await createSeries(tick, NOW);
	expect(await listSeries()).toEqual([{ ...tick, id, activeFrom: null, continuedAt: null, createdAt: '2026-12-30T09:00', overrides: [], doses: [] }]);
	expect(await getSeries(id)).toEqual((await listSeries())[0]);
	expect(await getSeries(9999)).toBeNull();
});
test('a series without repetition keeps rec null', async () => {
	const { id } = await createSeries({ ...tick, kind: 'vaccine', rec: null, times: ['08:00'] }, NOW);
	expect(await getSeries(id)).toMatchObject({ kind: 'vaccine', rec: null, times: ['08:00'] });
});
test('two people at once: one dose, the other learns who gave it', async () => {
	const { id } = await createSeries(tick, NOW);
	const r = await Promise.all([give(key(id), yuriy), give(key(id), olena)]);
	expect(r.map((x) => x.status).sort()).toEqual(['already', 'given']);
	const already = r.find((x) => x.status === 'already') as Extract<GiveResult, { status: 'already' }>;
	const [s] = await listSeries();
	expect(s.doses).toHaveLength(1);
	expect(already.dose).toEqual(s.doses[0]);
	expect(s.doses[0].givenAt).toBe('2026-12-30T09:00');
});
test('a dose for a day the rule does not have is gone', async () => {
	const { id } = await createSeries(tick, NOW);
	expect((await give(key(id, '2026-12-27'), yuriy)).status).toBe('gone');
	expect((await give(key(9999), yuriy)).status).toBe('gone');
});
test('a cancelled or hidden event is gone, an orphan dose is already', async () => {
	const { id } = await createSeries(tick, NOW);
	await mutate(id, NOW, (s) => ({
		update: { ...s, overrides: [{ ...key(id), cancelled: true, date: '2026-12-26', time: null, title: '', booked: false }] },
		insert: [], remove: false
	}));
	expect((await give(key(id), yuriy)).status).toBe('gone');
	await mutate(id, NOW, (s) => ({ update: { ...s, overrides: [], activeFrom: '2027-01-01' }, insert: [], remove: false }));
	expect((await give(key(id), yuriy)).status).toBe('gone');
	await mutate(id, NOW, (s) => ({ update: { ...s, activeFrom: null }, insert: [], remove: false }));
	await give(key(id), yuriy);
	await mutate(id, NOW, (s) => ({ update: { ...s, start: '2027-01-05' }, insert: [], remove: false }));
	expect((await give(key(id), olena)).status).toBe('already');
});
test('a split is atomic and undo restores ids, overrides and doses', async () => {
	const { id } = await createSeries(tick, NOW);
	await give(key(id), yuriy);
	const before = await listSeries();
	const r = await mutate(id, NOW, (s) => editSeries(s, findOccurrence(s, key(id, '2027-01-26'))!, { ...tick, start: '2027-01-30' }, 'next', at('2026-12-30T09:00')));
	expect(await listSeries()).toHaveLength(2);
	expect(await undo(undoIdOf(r), NOW)).toBe(true);
	expect(await listSeries()).toEqual(before);
});
test('a rewrite may permute dose keys and hand doses to a new series without losing their time', async () => {
	const { id } = await createSeries({ ...tick, times: ['08:00', '20:00'] }, NOW);
	await give(key(id), yuriy, later(1_234));
	await give({ ...key(id), keyIdx: 1 }, olena, later(120_000));
	const stamps = [epoch(later(1_234)), epoch(later(120_000))];
	const before = (await getSeries(id))!;
	const swap = await mutate(id, later(300_000), (s) => ({
		update: { ...s, doses: s.doses.map((d) => ({ ...d, keyIdx: 1 - d.keyIdx })) }, insert: [], remove: false
	}));
	expect((await getSeries(id))!.doses.map((d) => [d.keyIdx, d.userName])).toEqual([[0, 'Олена'], [1, 'Юрій']]);
	expect(await doseStamps()).toEqual([stamps[1], stamps[0]]);
	expect(await undo(undoIdOf(swap), later(300_000))).toBe(true);
	expect(await getSeries(id)).toEqual(before);
	expect(await doseStamps()).toEqual(stamps);

	const handover = await mutate(id, later(300_000), (s) => {
		const { id: _, ...copy } = s;
		return { update: null, insert: [{ ...copy, continuedAt: '2027-02-01T00:00' }], remove: true };
	});
	const [moved] = await listSeries();
	expect(moved.id).not.toBe(id);
	expect(moved).toEqual({ ...before, id: moved.id, continuedAt: '2027-02-01T00:00' });
	expect(await doseStamps()).toEqual(stamps);
	expect(await undo(undoIdOf(handover), later(300_000))).toBe(true);
	expect(await listSeries()).toEqual([before]);
	expect(await doseStamps()).toEqual(stamps);
});
test('continuedAt is saved and undo restores it', async () => {
	const { id } = await createSeries(tick, NOW);
	const set = (continuedAt: string | null) => mutate(id, NOW, (s) => ({ update: { ...s, continuedAt }, insert: [], remove: false }));
	await set('2027-02-01T00:00');
	const r = await set(null);
	expect((await getSeries(id))!.continuedAt).toBeNull();
	expect(await undo(undoIdOf(r), NOW)).toBe(true);
	expect((await getSeries(id))!.continuedAt).toBe('2027-02-01T00:00');
});
test('a removed dose comes back with undo', async () => {
	const { id } = await createSeries(tick, NOW);
	await give(key(id), yuriy, later(1_234));
	const before = await listSeries();
	const r = await removeDose(key(id), NOW);
	expect((await getSeries(id))!.doses).toEqual([]);
	expect(await removeDose(key(id), NOW)).toEqual({ ok: false });
	expect(await removeDose(key(9999), NOW)).toEqual({ ok: false });
	expect(await undo(undoIdOf(r), NOW)).toBe(true);
	expect(await listSeries()).toEqual(before);
	expect(await doseStamps()).toEqual([epoch(later(1_234))]);
});
test('undo of a delete brings the doses back', async () => {
	const { id } = await createSeries(tick, NOW);
	await give(key(id), yuriy);
	const before = await listSeries();
	const r = await mutate(id, NOW, removeAll);
	expect(await listSeries()).toEqual([]);
	expect(await undo(undoIdOf(r), NOW)).toBe(true);
	expect(await listSeries()).toEqual(before);
});
test('undo refuses after someone else changed the series, after a minute, and twice', async () => {
	const { id, undoId } = await createSeries(tick, NOW);
	await give(key(id), olena);
	expect(await undo(undoId, NOW)).toBe(false);
	expect((await listSeries())[0].doses).toHaveLength(1);
	const second = await createSeries(tick, NOW);
	expect(await undo(second.undoId, later(61_000))).toBe(false);
	const third = await createSeries(tick, NOW);
	expect([await undo(third.undoId, NOW), await undo(third.undoId, NOW)]).toEqual([true, false]);
});
test('the undo memory keeps the last 50 entries', () => {
	const entry = { ids: [], before: [], after: [], stored: { items: [], doses: [], marks: [] } };
	const ids = Array.from({ length: 51 }, () => remember(entry, NOW));
	expect(new Set(ids).size).toBe(51);
	expect(take(ids[0], NOW)).toBeNull();
	expect(take(ids[1], NOW)).not.toBeNull();
});
test('undo keeps the marks of reminders already sent', async () => {
	const { id } = await createSeries(tick, NOW);
	const r = { ...key(id), dueAt: '2026-12-26T09:00', reminder: 'late:2026-12-30' };
	await markHealthReminder(r, NOW);
	const g = await give(key(id), yuriy);
	expect(await undo(undoIdOf(g), NOW)).toBe(true);
	expect(await markHealthReminder(r, NOW)).toBe(false);
	const d = await mutate(id, NOW, removeAll);
	expect(await undo(undoIdOf(d), NOW)).toBe(true);
	expect(await markHealthReminder(r, NOW)).toBe(false);
});
test('a mark made after a change survives its undo', async () => {
	const { id } = await createSeries(tick, NOW);
	const g = await give(key(id), yuriy);
	const r = { ...key(id), dueAt: '2027-01-26T09:00', reminder: '0' };
	await markHealthReminder(r, NOW);
	expect(await undo(undoIdOf(g), NOW)).toBe(true);
	expect(await markHealthReminder(r, NOW)).toBe(false);
});
test('mutate on a missing series or a null change does nothing', async () => {
	const { id } = await createSeries(tick, NOW);
	expect(await mutate(9999, NOW, removeAll)).toEqual({ ok: false });
	expect(await mutate(id, NOW, () => null)).toEqual({ ok: false });
	expect(await listSeries()).toHaveLength(1);
});
test('a reminder is marked once per due time, never for a missing series', async () => {
	const { id } = await createSeries(tick, NOW);
	const r = { ...key(id), dueAt: '2026-12-26T09:00', reminder: '0' };
	expect([await markHealthReminder(r, NOW), await markHealthReminder(r, NOW), await markHealthReminder({ ...r, dueAt: '2026-12-28T10:00' }, NOW)]).toEqual([true, false, true]);
	expect(await markHealthReminder({ ...r, seriesId: 9999 }, NOW)).toBe(false);
});
