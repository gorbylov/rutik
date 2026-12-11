import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { fd } from '../../../../test/event';
import { db } from '../db';
import { walks } from '../db/schema';
import { deleteWalkAction, editWalkAction } from './actions';
import { createWalk } from './repo';

let id: string;
beforeEach(async () => {
	await resetDb();
	const userId = await addUser('yuriy@example.com', 'Юрій');
	const { walk } = await createWalk({ userId, peeCount: 2, pooCount: 1, now: new Date('2026-12-11T12:10:00Z') });
	id = String(walk.id);
});

const now = new Date('2026-12-11T13:00:00Z');

test('edit: valid input changes time (as Kyiv time) and counts', async () => {
	expect(await editWalkAction(fd({ id, walkedAt: '2026-01-01T10:00', pee: '4', poo: '0' }), now)).toEqual({ ok: true });
	expect((await db.select().from(walks))[0]).toMatchObject({ peeCount: 4, pooCount: 0, walkedAt: new Date('2026-01-01T08:00:00Z') });
});

test.each([
	[{ walkedAt: '', pee: '1', poo: '1' }, 'Вкажіть дату й час прогулянки.'],
	[{ walkedAt: 'yesterday', pee: '1', poo: '1' }, 'Вкажіть дату й час прогулянки.'],
	[{ walkedAt: '2999-01-01T10:00', pee: '1', poo: '1' }, 'Час прогулянки не може бути в майбутньому.'],
	[{ walkedAt: '2026-01-01T10:00', pee: '99', poo: '1' }, 'Кількість має бути від 0 до 9.'],
	[{ walkedAt: '2026-01-01T10:00', pee: '1' }, 'Кількість має бути від 0 до 9.']
])('edit: %j → 400 and nothing changes', async (fields, message) => {
	const r = await editWalkAction(fd({ id, ...fields } as Record<string, string>), now);
	expect(r).toMatchObject({ status: 400, data: { message } });
	expect((await db.select().from(walks))[0]).toMatchObject({ peeCount: 2, pooCount: 1, walkedAt: new Date('2026-12-11T12:10:00Z') });
});

test.each(['99999', 'x', '', '1.5', '-1'])('edit: id %j → 404', async (badId) => {
	expect(await editWalkAction(fd({ id: badId, walkedAt: '2026-01-01T10:00', pee: '1', poo: '1' }), now))
		.toMatchObject({ status: 404, data: { message: 'Цієї прогулянки вже немає.' } });
});

test('delete: ok, then 404 for the already deleted walk', async () => {
	expect(await deleteWalkAction(fd({ id }))).toEqual({ ok: true });
	expect(await db.select().from(walks)).toHaveLength(0);
	expect(await deleteWalkAction(fd({ id }))).toMatchObject({ status: 404 });
	expect(await deleteWalkAction(fd({}))).toMatchObject({ status: 404 });
});
