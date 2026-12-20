import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../test/db';
import { event } from '../../../test/event';
import type { SessionUser } from '../../lib/server/auth/session';
import { getState, recentCues } from '../../lib/server/training/repo';
import { actions, load } from './+page.server';

let user: SessionUser;
beforeEach(async () => {
	await resetDb();
	const id = await addUser('yuriy@example.com', 'Юрчик');
	await addUser('svitlana@example.com', 'Світланка');
	user = { id, email: 'yuriy@example.com', displayName: 'Юрчик', pictureUrl: null };
});

test('load returns the overview', async () => {
	expect(await load(event(user))).toMatchObject({ stage: 0, partner: 'Світланка' });
});

test('cut, cue and stage actions', async () => {
	await actions.cut(event(user));
	expect((await getState(new Date())).cut).toBe(true);
	await actions.cue(event(user, { calm: '1' }));
	await actions.cue(event(user, { calm: '0' }));
	expect((await recentCues(1))[0]).toMatchObject({ ok: 1, total: 2 });
	expect(await actions.stage(event(user, { stage: '4' }))).toEqual({ ok: true });
	expect((await getState(new Date())).stage).toBe(4);
});

test.each([{ stage: '8' }, { stage: '-1' }, { stage: '2.5' }, {}])('stage rejects %o', async (f) => {
	expect(await actions.stage(event(user, f as Record<string, string>))).toMatchObject({ status: 400, data: { message: 'Невірний етап.' } });
});

test.each([{ calm: '2' }, {}])('cue rejects %o', async (f) => {
	expect(await actions.cue(event(user, f as Record<string, string>))).toMatchObject({ status: 400, data: { message: 'Невірні дані.' } });
	expect(await recentCues(1)).toEqual([]);
});
