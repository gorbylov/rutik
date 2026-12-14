import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { S, k } from '../../walks/testkit';
import { db } from '../db';
import { walks } from '../db/schema';
import { createAccident } from '../accidents/repo';
import {
	WalkInputError, createWalk, deleteWalk, historyPage, lastPeeAt, markReminderSent, recentWalks,
	sentReminderKeys, updateWalk, validateCounts
} from './repo';

let u1: number;
let u2: number;
beforeEach(async () => {
	await resetDb();
	u1 = await addUser('yuriy@example.com', 'Юрій');
	u2 = await addUser('olena@example.com', 'Олена');
});

/** Прогулянка в заданий момент: створюємо «зараз» цим моментом. */
const at = (when: Date, userId = u1, pee = 2, poo = 1) => createWalk({ userId, peeCount: pee, pooCount: poo, now: when });

test.each([[2, 1, { peeCount: 2, pooCount: 1 }], ['0', '9', { peeCount: 0, pooCount: 9 }]])(
	'validateCounts ok %j %j', (a, b, out) => {
		expect(validateCounts(a, b)).toEqual(out);
	}
);

test.each([[99, 1], [-1, 1], ['abc', 1], [1.5, 1], [null, 1], [1, 10], ['', 1], [undefined, 1], ['1e0', 1], [' 2', 1]])(
	'validateCounts rejects %j %j', (a, b) => {
		expect(() => validateCounts(a, b)).toThrow(WalkInputError);
	}
);

test('createWalk stores now; second tap within 60s returns the first', async () => {
	const t = new Date('2026-12-11T12:10:00Z');
	const a = await at(t);
	expect(a.created).toBe(true);
	expect(a.walk).toMatchObject({ walkedAt: t, createdAt: t, userId: u1, peeCount: 2, pooCount: 1 });
	const b = await at(new Date(t.getTime() + 59_000));
	expect(b).toMatchObject({ created: false, walk: { id: a.walk.id } });
	expect((await at(new Date(t.getTime() + 5_000), u2, 1, 0)).created).toBe(true);
	expect((await at(new Date(t.getTime() + 61_000))).created).toBe(true);
	expect(await db.select().from(walks)).toHaveLength(3);
});

test('updateWalk edits; missing id is false; future time is rejected', async () => {
	const now = new Date('2026-12-11T12:10:00Z');
	const { walk } = await at(now);
	expect(await updateWalk(walk.id, { walkedAt: new Date('2026-12-11T10:00:00Z'), peeCount: 3, pooCount: 0, now })).toBe(true);
	expect((await db.select().from(walks))[0]).toMatchObject({ walkedAt: new Date('2026-12-11T10:00:00Z'), peeCount: 3, pooCount: 0, updatedAt: now });
	expect(await updateWalk(99999, { walkedAt: now, peeCount: 1, pooCount: 1, now })).toBe(false);
	await expect(updateWalk(walk.id, { walkedAt: new Date('2026-12-11T13:00:00Z'), peeCount: 1, pooCount: 1, now })).rejects.toThrow(WalkInputError);
	await expect(updateWalk(walk.id, { walkedAt: now, peeCount: 12, pooCount: 1, now })).rejects.toThrow(WalkInputError);
});

test('deleteWalk: true then false', async () => {
	const { walk } = await at(new Date());
	expect(await deleteWalk(walk.id)).toBe(true);
	expect(await deleteWalk(walk.id)).toBe(false);
});

test('lastPeeAt ignores walks without pee; null on empty', async () => {
	expect(await lastPeeAt()).toBeNull();
	await at(new Date('2026-12-11T08:00:00Z'), u1, 1, 1);
	await at(new Date('2026-12-11T12:00:00Z'), u1, 0, 1);
	expect(await lastPeeAt()).toEqual(new Date('2026-12-11T08:00:00Z'));
});

test('recentWalks: last 15 dog days, ascending, with user names', async () => {
	await at(k('2026-11-25T12:00'));
	await at(k('2026-11-26T01:30')); // ще «собачий день» 25 листопада
	await at(k('2026-11-26T12:00'), u2);
	await at(k('2026-12-11T09:00'));
	const rows = await recentWalks(k('2026-12-11T16:30'), S);
	expect(rows.map((r) => r.walkedAt)).toEqual([k('2026-11-26T12:00'), k('2026-12-11T09:00')]);
	expect(rows[0].userName).toBe('Олена');
});

test('historyPage: 7 dog days per page, newest first, 00:30 walk belongs to the previous day', async () => {
	for (let d = 3; d <= 11; d++) await at(k(`2026-12-${String(d).padStart(2, '0')}T12:00`));
	await at(k('2026-12-12T00:30'), u2);
	const p0 = await historyPage(0, S);
	expect(p0.pages).toBe(2);
	expect(p0.days).toHaveLength(7);
	expect(p0.days.map((d) => d.dogDate)).toEqual(['2026-12-11', '2026-12-10', '2026-12-09', '2026-12-08', '2026-12-07', '2026-12-06', '2026-12-05']);
	expect(p0.days[0].walks).toHaveLength(2);
	expect(p0.days[0].walks.map((r) => r.userName)).toEqual(['Олена', 'Юрій']);
	const p1 = await historyPage(1, S);
	expect(p1.days.map((d) => d.dogDate)).toEqual(['2026-12-04', '2026-12-03']);
	expect((await historyPage(7, S)).page).toBe(1);
	expect((await historyPage(-3, S)).page).toBe(0);
	expect((await historyPage(Number.NaN, S)).page).toBe(0);
});

test('historyPage on empty database', async () => {
	expect(await historyPage(0, S)).toEqual({ days: [], page: 0, pages: 1 });
});

test('reminder keys: first mark wins', async () => {
	expect(await markReminderSent('2026-12-11', 2, new Date())).toBe(true);
	expect(await markReminderSent('2026-12-11', 2, new Date())).toBe(false);
	expect(await markReminderSent('2026-12-10', 0, new Date())).toBe(true);
	expect(await sentReminderKeys(['2026-12-11', '2026-12-12'])).toEqual(new Set(['2026-12-11:2']));
	expect(await sentReminderKeys([])).toEqual(new Set());
});

test('lastPeeAt is the later of a walk pee and a home pee; a home poo does not count', async () => {
	const t = (h: number) => new Date(Date.UTC(2026, 11, 14, h));
	await createWalk({ userId: u1, peeCount: 1, pooCount: 0, now: t(8) });
	await createAccident({ userId: u1, place: 'floor', peeCount: 0, pooCount: 1, now: t(10) });
	expect(await lastPeeAt()).toEqual(t(8));
	await createAccident({ userId: u1, place: 'sofa', peeCount: 1, pooCount: 0, now: t(12) });
	expect(await lastPeeAt()).toEqual(t(12));
	await createWalk({ userId: u1, peeCount: 2, pooCount: 0, now: t(14) });
	expect(await lastPeeAt()).toEqual(t(14));
});

test('historyPage includes days that have only a home accident and counts them in paging', async () => {
	for (let d = 1; d <= 7; d++) await createWalk({ userId: u1, peeCount: 1, pooCount: 1, now: k(`2026-12-0${d}T10:00`) });
	await createAccident({ userId: u1, place: 'sofa', peeCount: 1, pooCount: 0, now: k('2026-12-08T10:00') });
	const first = await historyPage(0, S);
	expect(first.pages).toBe(2);
	expect(first.days[0]).toMatchObject({ dogDate: '2026-12-08', walks: [], accidents: [{ place: 'sofa' }] });
	expect(first.days[1]).toMatchObject({ dogDate: '2026-12-07', accidents: [] });
	expect((await historyPage(1, S)).days.map((d) => d.dogDate)).toEqual(['2026-12-01']);
});

test('historyPage puts a home accident at 01:30 into the previous dog day', async () => {
	await createWalk({ userId: u1, peeCount: 1, pooCount: 1, now: k('2026-12-07T20:00') });
	await createAccident({ userId: u1, place: 'bed', peeCount: 1, pooCount: 0, now: k('2026-12-08T01:30') });
	const { days } = await historyPage(0, S);
	expect(days.map((d) => [d.dogDate, d.walks.length, d.accidents.length])).toEqual([['2026-12-07', 1, 1]]);
});
