import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { event } from '../../../../test/event';
import type { SessionUser } from '../../../lib/server/auth/session';
import { saveSession } from '../../../lib/server/training/repo';
import { actions, load } from './+page.server';

let user: SessionUser;
beforeEach(async () => {
	await resetDb();
	const id = await addUser('yuriy@example.com', 'Юрчик');
	user = { id, email: 'yuriy@example.com', displayName: 'Юрчик', pictureUrl: null };
});

const one = (userId: number) => {
	const now = new Date();
	return saveSession({ clientId: '11111111-1111-4111-8111-111111111111', stage: 3, userId, startedAt: now, endedAt: now, exits: [{ s: 30, r: 'calm' }] });
};

test('load lists sessions newest first', async () => {
	await one(user.id);
	expect(await load(event(user))).toMatchObject({ sessions: [{ stage: 3, day: 'сьогодні', by: 'Юрчик' }] });
});

test('delete removes a session; a missing one is 404', async () => {
	const { id } = await one(user.id);
	expect(await actions.delete(event(user, { id: String(id) }))).toEqual({ ok: true });
	expect(await actions.delete(event(user, { id: String(id) }))).toMatchObject({ status: 404, data: { message: 'Цієї сесії вже немає.' } });
	expect(await actions.delete(event(user, { id: 'x' }))).toMatchObject({ status: 404 });
});
