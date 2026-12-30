import { beforeEach, expect, test, vi } from 'vitest';
import { addUser, resetDb } from '../../test/db';
import { event } from '../../test/event';
import type { SessionUser } from '../lib/server/auth/session';
import { db } from '../lib/server/db';
import { walks } from '../lib/server/db/schema';
import { sendSlack } from '../lib/server/slack';
import { createAccident } from '../lib/server/accidents/repo';
import { createSeries, listSeries } from '../lib/server/health/repo';
import { setScheduleCell } from '../lib/server/schedule/repo';
import { createWalk, updateWalk } from '../lib/server/walks/repo';
import type { AccidentView, CellView } from '../lib/server/walks/view';
import { localNow } from '../lib/health/dates';
import { k } from '../lib/walks/testkit';
import { actions, load } from './+page.server';

vi.mock('../lib/server/slack', () => ({ sendSlack: vi.fn() }));
vi.mock('../lib/server/health/repo', async (original) => {
	const repo = await original<typeof import('../lib/server/health/repo')>();
	return { ...repo, listSeries: vi.fn(repo.listSeries) };
});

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
	expect(d).toMatchObject({ last: null, walkCount: 0, accidents: [], lastPeeAt: null });
	expect(Number.isNaN(Date.parse(d.nextAt))).toBe(false);
	expect(d.maxLocalInput).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
});

test('load: walk cells are the current dog day, ascending, with Kyiv times', async () => {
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
	const today = d.cells.flatMap((c: CellView) => (c.kind === 'walk' ? [c.walk] : []));
	expect(today.map((w: { id: number }) => w.id)).toEqual([peeId, lastId]);
	expect(d.walkCount).toBe(2);
	expect(today[0]).toMatchObject({ userName: 'Олена', peeCount: 2, pooCount: 1 });
	expect(today[0].time).toMatch(/^\d{2}:\d{2}$/);
	expect(d.last?.id).toBe(lastId);
	expect(d.lastPeeAt).toBe(new Date(now.getTime() - 2 * 60_000).toISOString());
});

test('accident action records a home accident and notifies Slack once', async () => {
	const r = await actions.accident(event(user, { place: 'sofa', pee: '1', poo: '0' }));
	expect(r).toMatchObject({ ok: true, created: true, place: 'sofa' });
	expect((r as { time: string }).time).toMatch(/^\d{2}:\d{2}$/);
	await vi.waitFor(() => expect(sendSlack).toHaveBeenCalledTimes(1));
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toMatch(/^😤 Рутік нашкодила на диван о \d\d:\d\d · Олена · 💦$/);
});

test('accident action rejects zeros and unknown place without Slack', async () => {
	expect(await actions.accident(event(user, { place: 'sofa', pee: '0', poo: '0' }))).toMatchObject({ status: 400, data: { message: 'Позначте, що саме сталося.' } });
	expect(await actions.accident(event(user, { place: 'roof', pee: '1', poo: '0' }))).toMatchObject({ status: 400 });
	expect(sendSlack).not.toHaveBeenCalled();
});

test('double tap on accident creates one record and one Slack message', async () => {
	await actions.accident(event(user, { place: 'sofa', pee: '1', poo: '0' }));
	expect(await actions.accident(event(user, { place: 'sofa', pee: '1', poo: '0' }))).toMatchObject({ ok: true, created: false, place: 'sofa' });
	// Інше місце за ту саму хвилину — це вже інший випадок.
	expect(await actions.accident(event(user, { place: 'bed', pee: '1', poo: '0' }))).toMatchObject({ ok: true, created: true, place: 'bed' });
	vi.mocked(sendSlack).mockClear();
	await actions.accident(event(user, { place: 'bed', pee: '1', poo: '0' }));
	expect(sendSlack).not.toHaveBeenCalled();
});

test('accident action does not wait for Slack and survives its failure', async () => {
	vi.mocked(sendSlack).mockRejectedValue(new Error('boom'));
	expect(await actions.accident(event(user, { place: 'sofa', pee: '1', poo: '0' }))).toMatchObject({ ok: true, created: true });
});

test('a home accident never counts as a walk', async () => {
	await actions.walk(event(user, { pee: '2', poo: '1' }));
	const before = (await load(event(user))) as Home;
	user.id = await addUser('yuriy@example.com', 'Юрій'); // інша людина: без захисту від подвійного дотику
	await actions.accident(event(user, { place: 'floor', pee: '1', poo: '1' }));
	const after = (await load(event(user))) as Home;
	expect(after.walkCount).toBe(before.walkCount);
	expect(after.last).toEqual(before.last);
	expect(after.nextAt).toBe(before.nextAt);
	expect(after.cells).toEqual(before.cells);
	expect(after.accidents).toMatchObject([{ place: 'floor', peeCount: 1, pooCount: 1 }]);
	expect(after.accidents[0].time).toMatch(/^\d{2}:\d{2}$/);
	expect(after.lastPeeAt).not.toBeNull();
});

test('a walk right after a home accident is recorded as a walk', async () => {
	await actions.accident(event(user, { place: 'floor', pee: '1', poo: '0' }));
	expect(await actions.walk(event(user, { pee: '2', poo: '1' }))).toMatchObject({ ok: true, created: true });
	expect(((await load(event(user))) as Home).walkCount).toBe(1);
});

test('load shows only accidents of the current dog day', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	try {
		vi.setSystemTime(k('2026-12-14T10:00'));
		await createAccident({ userId: user.id, place: 'bed', peeCount: 1, pooCount: 0, now: k('2026-12-14T01:30') }); // ще вчорашній день
		await createAccident({ userId: user.id, place: 'sofa', peeCount: 1, pooCount: 0, now: k('2026-12-14T02:30') });
		expect(((await load(event(user))) as Home).accidents.map((a: AccidentView) => a.place)).toEqual(['sofa']);
	} finally {
		vi.useRealTimers();
	}
});

test('load returns at least three cells; expected ones carry ISO and Kyiv time', async () => {
	const cells = ((await load(event(user))) as Home).cells;
	expect(cells.length).toBeGreaterThanOrEqual(3);
	for (const c of cells) if (c.kind === 'expected') {
		expect(Number.isNaN(Date.parse(c.at))).toBe(false);
		expect(c.time).toMatch(/^\d{2}:\d{2}$/);
	}
});

const fill = async (userId: number) => {
	for (let weekday = 0; weekday < 7; weekday++) for (const slot of [0, 1, 2] as const) await setScheduleCell({ weekday, slot, userId });
};
test('empty schedule: no turn, expected cells have no name', async () => {
	const data = (await load(event(user))) as Home;
	// null, а не об'єкт без імені: так стару відкриту сторінку оновлення даних не ламає.
	expect(data.turn).toBeNull();
	expect(data.nextSlot.time).toMatch(/^\d{2}:\d{2}$/);
	expect(data.nextSlot.when).toMatch(/^(Завтра, )?(ранок|обід|вечір)$/i);
	for (const c of data.cells) if (c.kind === 'expected') expect(c).toMatchObject({ who: null, mine: false });
});
test('my turn: turn and expected cells are mine', async () => {
	await fill(user.id);
	const data = (await load(event(user))) as Home;
	expect(data.turn).toMatchObject({ name: 'Олена', mine: true, when: data.nextSlot.when, time: data.nextSlot.time });
	expect(data.turn!.when).toMatch(/^(Завтра, )?(ранок|обід|вечір)$/i);
	for (const c of data.cells) if (c.kind === 'expected') expect(c).toMatchObject({ who: 'Олена', mine: true });
});
test('partner\'s turn: named, not mine', async () => {
	const partner = await addUser('yuriy@example.com', 'Юра');
	await fill(partner);
	const data = (await load(event(user))) as Home;
	expect(data.turn).toMatchObject({ name: 'Юра', mine: false });
});

test('editAccident and deleteAccident actions do not notify Slack', async () => {
	const { accident } = await createAccident({ userId: user.id, place: 'bed', peeCount: 1, pooCount: 0, now: new Date() });
	const id = String(accident.id);
	expect(await actions.editAccident(event(user, { id, happenedAt: '2026-01-01T10:00', place: 'sofa', pee: '0', poo: '2' }))).toEqual({ ok: true });
	expect(await actions.deleteAccident(event(user, { id }))).toEqual({ ok: true });
	expect(sendSlack).not.toHaveBeenCalled();
});

test('load gives the usual pee count for the current time of day', async () => {
	const data = (await load(event(user))) as Home;
	expect([5, 2, 3]).toContain(data.defaultPee);
});

test('home carries the health chip and its event', async () => {
	expect(((await load(event(user))) as Home).health).toMatchObject({ chip: null, event: null });
	// Учора за Києвом — прострочена подія, хоч яка зараз година.
	const day = localNow(new Date(Date.now() - 86_400_000), 'Europe/Kyiv').date;
	await createSeries({ kind: 'pill', title: 'Від кліщів', note: '', start: day, times: [], rec: null, notify: [] }, new Date());
	const d = (await load(event(user))) as Home;
	expect(d.health).toMatchObject({
		today: localNow(new Date(), 'Europe/Kyiv').date,
		chip: { tone: 'late', text: '💊 Від кліщів: прострочено', key: { seriesId: 1, keyDate: day, keyIdx: 0 } },
		event: { key: { seriesId: 1, keyDate: day, keyIdx: 0 }, status: 'late' }
	});
});

test('home keeps working when the health part fails', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.mocked(listSeries).mockRejectedValueOnce(new Error('boom'));
	const d = (await load(event(user))) as Home;
	expect(d).toMatchObject({ walkCount: 0, health: { chip: null, event: null } });
	expect(log).toHaveBeenCalledTimes(1);
	log.mockRestore();
});

test('home has both walk and health actions', () => {
	expect(Object.keys(actions)).toEqual(expect.arrayContaining(['walk', 'edit', 'delete', 'healthGive', 'healthUndo']));
});
