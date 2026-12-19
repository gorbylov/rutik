import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../test/db';
import { event } from '../../../test/event';
import type { SessionUser } from '../../lib/server/auth/session';
import { scheduleCells } from '../../lib/server/schedule/repo';
import { actions, load } from './+page.server';

type Data = Exclude<Awaited<ReturnType<typeof load>>, void>;

let user: SessionUser;
let yuriy: number;
let svitlana: number;
beforeEach(async () => {
	await resetDb();
	yuriy = await addUser('yuriy@example.com', 'Юра');
	svitlana = await addUser('svitlana@example.com', 'Світлана');
	user = { id: yuriy, email: 'yuriy@example.com', displayName: 'Юра', pictureUrl: null };
});

test('load on an empty schedule', async () => {
	const data = (await load(event(user))) as Data;
	expect(data).toMatchObject({ cells: [], people: [{ id: yuriy, name: 'Юра' }, { id: svitlana, name: 'Світлана' }] });
	expect(data.today).toBeGreaterThanOrEqual(0);
	expect(data.today).toBeLessThanOrEqual(6);
	expect(data.next.weekday).toBeGreaterThanOrEqual(0);
	expect(data.next.weekday).toBeLessThanOrEqual(6);
	expect([0, 1, 2]).toContain(data.next.slot);
});

test('set assigns a cell and load returns it', async () => {
	expect(await actions.set(event(user, { weekday: '6', slot: '2', userId: String(svitlana) }))).toEqual({ ok: true, weekday: 6, slot: 2, userId: svitlana });
	expect(((await load(event(user))) as Data).cells).toEqual([{ weekday: 6, slot: 2, userId: svitlana }]);
});

test.each([
	{ weekday: '7', slot: '0' }, { weekday: '0', slot: '3' }, { weekday: '1.5', slot: '0' }, { weekday: '', slot: '0' }, { slot: '0' }, { weekday: '0' }
])('set rejects %o', async (fields) => {
	const r = await actions.set(event(user, { userId: String(yuriy), ...fields } as Record<string, string>));
	expect(r).toMatchObject({ status: 400, data: { message: 'Невірна клітинка.' } });
	expect(await scheduleCells()).toEqual([]);
});

test('set rejects an unknown person', async () => {
	expect(await actions.set(event(user, { weekday: '0', slot: '0', userId: '9999' }))).toMatchObject({ status: 400, data: { message: 'Невірна клітинка.' } });
	expect(await scheduleCells()).toEqual([]);
});

test('set rejects a huge person id with 400, not a 500', async () => {
	expect(await actions.set(event(user, { weekday: '0', slot: '0', userId: '99999999999999999999' }))).toMatchObject({ status: 400, data: { message: 'Невірна клітинка.' } });
	expect(await scheduleCells()).toEqual([]);
});
