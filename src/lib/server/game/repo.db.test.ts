import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { db } from '../db';
import { gameScores } from '../db/schema';
import { parseScore, recordGame, scoreTable } from './repo';

let u1: number;
let u2: number;
beforeEach(async () => {
	await resetDb();
	u1 = await addUser('yurii@example.com', 'Юрій');
	u2 = await addUser('olena@example.com', 'Олена');
});

const now = new Date('2026-12-16T10:00:00Z');
const later = new Date('2026-12-16T11:00:00Z');

test('parseScore accepts whole numbers 0–9999 only', () => {
	expect(parseScore(0)).toBe(0); expect(parseScore(9999)).toBe(9999);
	for (const bad of [-1, 10000, 1.5, '12', null, undefined, NaN, Infinity, {}]) expect(parseScore(bad)).toBeNull();
});
test('the first game creates the row and is a new best', async () => {
	expect(await recordGame(u1, 12, now)).toEqual({ newBest: true });
	expect(await scoreTable()).toEqual([{ userId: u1, name: 'Юрій', best: 12 }]);
});
test('a worse or equal game keeps the best and still counts', async () => {
	await recordGame(u1, 12, now);
	expect(await recordGame(u1, 5, later)).toEqual({ newBest: false });
	expect(await recordGame(u1, 12, later)).toEqual({ newBest: false });
	const [row] = await db.select().from(gameScores);
	expect(row).toMatchObject({ best: 12, bestAt: now, games: 3 });
});
test('a better game replaces the best and its time', async () => {
	await recordGame(u1, 12, now);
	expect(await recordGame(u1, 40, later)).toEqual({ newBest: true });
	expect((await db.select().from(gameScores))[0]).toMatchObject({ best: 40, bestAt: later, games: 2 });
});
test('a first game with zero is recorded but is not a new best', async () => {
	expect(await recordGame(u1, 0, now)).toEqual({ newBest: false });
	expect(await scoreTable()).toEqual([{ userId: u1, name: 'Юрій', best: 0 }]);
});
test('the table is sorted best first; a tie goes to who got there earlier; non-players are absent', async () => {
	await recordGame(u1, 30, later); await recordGame(u2, 30, now);
	expect((await scoreTable()).map((r) => r.name)).toEqual(['Олена', 'Юрій']);
	await recordGame(u1, 31, later);
	expect((await scoreTable()).map((r) => r.name)).toEqual(['Юрій', 'Олена']);
});
test('ten simultaneous games of one person lose nothing', async () => {
	await Promise.all(Array.from({ length: 10 }, (_, i) => recordGame(u1, i, now)));
	expect((await db.select().from(gameScores))[0]).toMatchObject({ best: 9, games: 10 });
});
