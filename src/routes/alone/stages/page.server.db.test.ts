import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { event } from '../../../../test/event';
import type { SessionUser } from '../../../lib/server/auth/session';
import { checkedItems, getState, setStage } from '../../../lib/server/training/repo';
import { actions, load } from './+page.server';

let user: SessionUser;
beforeEach(async () => {
	await resetDb();
	const id = await addUser('yuriy@example.com', 'Юрчик');
	user = { id, email: 'yuriy@example.com', displayName: 'Юрчик', pictureUrl: null };
});

test('load returns the overview', async () => {
	expect(await load(event(user))).toMatchObject({ stage: 0, partner: null });
});

test('stage action', async () => {
	expect(await actions.stage(event(user, { stage: '5' }))).toEqual({ ok: true });
	expect((await getState(new Date())).stage).toBe(5);
	expect(await actions.stage(event(user, { stage: '9' }))).toMatchObject({ status: 400, data: { message: 'Невірний етап.' } });
});

test('check toggles a manual condition of the current stage', async () => {
	await setStage(3, new Date());
	expect(await actions.check(event(user, { item: '0', on: '1' }))).toEqual({ ok: true });
	expect(await checkedItems(3)).toEqual([0]);
	await actions.check(event(user, { item: '0', on: '0' }));
	expect(await checkedItems(3)).toEqual([]);
});

test.each([{ item: '1', on: '1' }, { item: 'x', on: '1' }, { item: '0', on: 'yes' }, {}])('check rejects %o', async (f) => {
	await setStage(3, new Date());
	expect(await actions.check(event(user, f as Record<string, string>))).toMatchObject({ status: 400, data: { message: 'Невірні дані.' } });
});

test('goal accepts 1–8 hours', async () => {
	expect(await actions.goal(event(user, { hours: '2' }))).toEqual({ ok: true });
	expect((await getState(new Date())).goalSec).toBe(7200);
	for (const hours of ['0', '9', '1.5', '']) expect(await actions.goal(event(user, { hours }))).toMatchObject({ status: 400 });
});
