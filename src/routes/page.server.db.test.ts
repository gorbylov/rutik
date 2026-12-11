import { beforeEach, expect, test, vi } from 'vitest';
import { addUser, resetDb } from '../../test/db';
import { event } from '../../test/event';
import type { SessionUser } from '../lib/server/auth/session';
import { db } from '../lib/server/db';
import { walks } from '../lib/server/db/schema';
import { sendSlack } from '../lib/server/slack';
import { createWalk, updateWalk } from '../lib/server/walks/repo';
import { actions, load } from './+page.server';

vi.mock('../lib/server/slack', () => ({ sendSlack: vi.fn() }));

type Home = Exclude<Awaited<ReturnType<typeof load>>, void>;

let user: SessionUser;
beforeEach(async () => {
	await resetDb();
	const id = await addUser('olena@example.com', 'Олена');
	user = { id, email: 'olena@example.com', displayName: 'Олена', pictureUrl: null };
	vi.mocked(sendSlack).mockReset().mockResolvedValue(true);
});

test('walk action records now with given counts and notifies Slack once', async () => {
	const before = Date.now();
	const r = await actions.walk(event(user, { pee: '3', poo: '0' }));
	expect(r).toMatchObject({ ok: true, created: true });
	expect((r as { time: string }).time).toMatch(/^\d{2}:\d{2}$/);
	const rows = await db.select().from(walks);
	expect(rows).toHaveLength(1);
	expect(rows[0]).toMatchObject({ peeCount: 3, pooCount: 0, userId: user.id });
	expect(rows[0].walkedAt.getTime()).toBeGreaterThanOrEqual(before);
	expect(sendSlack).toHaveBeenCalledTimes(1);
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toMatch(/^🐕 Рутіка вигуляно о \d{2}:\d{2} · Олена · 💦💦💦, без 💩$/);
});

test('walk action does not wait for Slack and survives its failure', async () => {
	vi.mocked(sendSlack).mockReturnValue(new Promise(() => {}));
	expect(await actions.walk(event(user, { pee: '2', poo: '1' }))).toMatchObject({ ok: true });
	expect(await db.select().from(walks)).toHaveLength(1);
	await resetDb();
	user.id = await addUser('olena@example.com', 'Олена');
	vi.mocked(sendSlack).mockRejectedValue(new Error('boom'));
	expect(await actions.walk(event(user, { pee: '2', poo: '1' }))).toMatchObject({ ok: true });
});

test('double tap creates one walk and one Slack message', async () => {
	await actions.walk(event(user, { pee: '2', poo: '1' }));
	const r = await actions.walk(event(user, { pee: '2', poo: '1' }));
	expect(r).toMatchObject({ ok: true, created: false });
	expect(await db.select().from(walks)).toHaveLength(1);
	expect(sendSlack).toHaveBeenCalledTimes(1);
});

test.each([{ pee: '99', poo: '1' }, { pee: '-1', poo: '1' }, { pee: 'abc', poo: '1' }, { poo: '1' }])(
	'tampered counts %j → 400, nothing stored', async (fields) => {
		const r = await actions.walk(event(user, fields as Record<string, string>));
		expect(r).toMatchObject({ status: 400, data: { message: 'Кількість має бути від 0 до 9.' } });
		expect(await db.select().from(walks)).toHaveLength(0);
		expect(sendSlack).not.toHaveBeenCalled();
	}
);

test('edit and delete actions do not notify Slack', async () => {
	await actions.walk(event(user, { pee: '2', poo: '1' }));
	const id = String((await db.select().from(walks))[0].id);
	vi.mocked(sendSlack).mockClear();
	expect(await actions.edit(event(user, { id, walkedAt: '2026-01-01T10:00', pee: '4', poo: '0' }))).toEqual({ ok: true });
	expect(await actions.delete(event(user, { id }))).toEqual({ ok: true });
	expect(sendSlack).not.toHaveBeenCalled();
});

test('load on empty database', async () => {
	const d = (await load(event(user))) as Home;
	expect(d).toMatchObject({ last: null, today: [], lastPeeAt: null });
	expect(Number.isNaN(Date.parse(d.nextAt))).toBe(false);
	expect(d.maxLocalInput).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
});

test('load: today list is the current dog day, ascending, with Kyiv times', async () => {
	const now = new Date();
	const mk = async (minutesAgo: number, pee: number) => {
		const { walk } = await createWalk({ userId: user.id, peeCount: 1, pooCount: 1, now: new Date(now.getTime() - 3 * 86_400_000 - minutesAgo * 100_000) });
		await updateWalk(walk.id, { walkedAt: new Date(now.getTime() - minutesAgo * 60_000), peeCount: pee, pooCount: 1, now });
		return walk.id;
	};
	await mk(3 * 24 * 60, 1);          // три дні тому: не «сьогодні»
	const peeId = await mk(2, 2);      // 2 хв тому
	const lastId = await mk(1, 0);     // хвилину тому, без «пісь»
	const d = (await load(event(user))) as Home;
	expect(d.today.map((w: { id: number }) => w.id)).toEqual([peeId, lastId]);
	expect(d.today[0]).toMatchObject({ userName: 'Олена', peeCount: 2, pooCount: 1 });
	expect(d.today[0].time).toMatch(/^\d{2}:\d{2}$/);
	expect(d.last?.id).toBe(lastId);
	expect(d.lastPeeAt).toBe(new Date(now.getTime() - 2 * 60_000).toISOString());
});
