import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { db } from '../db';
import { homeAccidents } from '../db/schema';
import { WalkInputError, createWalk } from '../walks/repo';
import { accidentsBetween, createAccident, deleteAccident, updateAccident, validateAccident } from './repo';

let userId: number;
beforeEach(async () => {
	await resetDb();
	userId = await addUser('olena@example.com', 'Олена');
});

const now = new Date('2026-12-14T14:30:00Z');

test('validateAccident rejects unknown place and all-zero counts', () => {
	expect(() => validateAccident('kitchen', '1', '0')).toThrow(WalkInputError);
	expect(() => validateAccident('sofa', '0', '0')).toThrow('Позначте, що саме сталося.');
	expect(validateAccident('sofa', '1', '0')).toEqual({ place: 'sofa', peeCount: 1, pooCount: 0 });
});
test('createAccident stores now, place and counts', async () => {
	const { accident, created } = await createAccident({ userId, place: 'bed', peeCount: 1, pooCount: 2, now });
	expect(created).toBe(true);
	expect(accident).toMatchObject({ happenedAt: now, userId, place: 'bed', peeCount: 1, pooCount: 2 });
});
test('the same record again from the same person within 60 s returns the first', async () => {
	const first = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	const again = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now: new Date(now.getTime() + 59_000) });
	expect(again).toEqual({ accident: first.accident, created: false });
	const later = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now: new Date(now.getTime() + 61_000) });
	expect(later.created).toBe(true);
});
test('a different place or different counts within 60 s is a new record', async () => {
	await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	const soon = (ms: number) => new Date(now.getTime() + ms);
	expect((await createAccident({ userId, place: 'sofa', peeCount: 1, pooCount: 0, now: soon(10_000) })).created).toBe(true);
	expect((await createAccident({ userId, place: 'floor', peeCount: 0, pooCount: 1, now: soon(20_000) })).created).toBe(true);
	expect((await createAccident({ userId, place: 'floor', peeCount: 2, pooCount: 0, now: soon(30_000) })).created).toBe(true);
	expect(await accidentsBetween(now, soon(60_000))).toHaveLength(4);
});
test('a walk a moment earlier does not block an accident, and the reverse', async () => {
	await createWalk({ userId, peeCount: 2, pooCount: 1, now });
	expect((await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now: new Date(now.getTime() + 5_000) })).created).toBe(true);
	expect((await createWalk({ userId, peeCount: 2, pooCount: 1, now: new Date(now.getTime() + 70_000) })).created).toBe(true);
});
test('updateAccident changes time, place and counts; rejects zeros and the future', async () => {
	const { accident } = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	const at = new Date('2026-12-14T12:00:00Z');
	expect(await updateAccident(accident.id, { happenedAt: at, place: 'sofa', peeCount: 0, pooCount: 1, now })).toBe(true);
	expect(await accidentsBetween(new Date('2026-12-14T00:00:00Z'), new Date('2026-12-15T00:00:00Z')))
		.toMatchObject([{ happenedAt: at, place: 'sofa', peeCount: 0, pooCount: 1, userName: 'Олена' }]);
	await expect(updateAccident(accident.id, { happenedAt: at, place: 'sofa', peeCount: 0, pooCount: 0, now })).rejects.toThrow(WalkInputError);
	await expect(updateAccident(accident.id, { happenedAt: new Date(now.getTime() + 120_000), place: 'sofa', peeCount: 1, pooCount: 0, now })).rejects.toThrow('Час не може бути в майбутньому.');
	expect(await updateAccident(999, { happenedAt: at, place: 'sofa', peeCount: 1, pooCount: 0, now })).toBe(false);
});
test('accidentsBetween includes the start and excludes the end', async () => {
	const from = new Date('2026-12-14T00:00:00Z'), to = new Date('2026-12-15T00:00:00Z');
	await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now: from });
	await createAccident({ userId, place: 'bed', peeCount: 1, pooCount: 0, now: to });
	expect((await accidentsBetween(from, to)).map((a) => a.place)).toEqual(['floor']);
});
test('deleteAccident removes the record once', async () => {
	const { accident } = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	expect(await deleteAccident(accident.id)).toBe(true);
	expect(await deleteAccident(accident.id)).toBe(false);
});
test('the database itself refuses an all-zero record', async () => {
	await expect(db.insert(homeAccidents).values({ happenedAt: now, userId, place: 'floor', peeCount: 0, pooCount: 0, createdAt: now, updatedAt: now })).rejects.toThrow();
});
