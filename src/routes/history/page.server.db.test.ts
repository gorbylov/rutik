import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../test/db';
import { event } from '../../../test/event';
import type { SessionUser } from '../../lib/server/auth/session';
import { db } from '../../lib/server/db';
import { walks } from '../../lib/server/db/schema';
import { createAccident } from '../../lib/server/accidents/repo';
import { createWalk } from '../../lib/server/walks/repo';
import type { HistoryEntry } from '../../lib/server/walks/view';
import { k } from '../../lib/walks/testkit';
import { actions, load } from './+page.server';

type History = Exclude<Awaited<ReturnType<typeof load>>, void>;
const page = async (search: string) => (await load(event(user, {}, search))) as History;

let user: SessionUser;
beforeEach(async () => {
	await resetDb();
	const id = await addUser('olena@example.com', 'Олена');
	user = { id, email: 'olena@example.com', displayName: 'Олена', pictureUrl: null };
});

test('load returns 7 days with titles and clamps the page', async () => {
	for (let d = 1; d <= 9; d++) {
		for (const hm of ['08:00', '14:00']) {
			await createWalk({ userId: user.id, peeCount: 2, pooCount: 1, now: k(`2026-11-${String(d).padStart(2, '0')}T${hm}`) });
		}
	}
	const d = await page('?p=0');
	expect(d.days).toHaveLength(7);
	expect(d.pages).toBe(2);
	expect(d.days[0].count).toBe(2);
	expect(d.days[0].title).toMatch(/9 листопада/);
	expect(d.days[0].entries.map((e: HistoryEntry) => e.time)).toEqual(['14:00', '08:00']);
	expect(d.days[0].homeCount).toBe(0);
	expect(d.maxLocalInput).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
	expect((await page('?p=1')).days).toHaveLength(2);
	expect((await page('?p=50')).page).toBe(1);
	expect((await page('?p=abc')).page).toBe(0);
	expect((await page('?p=-2')).page).toBe(0);
	expect((await page('?p=1.9')).page).toBe(0);
});

test('load on empty database', async () => {
	expect(await page('')).toMatchObject({ days: [], page: 0, pages: 1 });
});

test('edit and delete actions work from history', async () => {
	const { walk } = await createWalk({ userId: user.id, peeCount: 2, pooCount: 1, now: k('2026-11-01T08:00') });
	const id = String(walk.id);
	expect(await actions.edit(event(user, { id, walkedAt: '2026-11-01T09:30', pee: '0', poo: '3' }))).toEqual({ ok: true });
	expect((await db.select().from(walks))[0]).toMatchObject({ peeCount: 0, pooCount: 3, walkedAt: k('2026-11-01T09:30') });
	expect(await actions.delete(event(user, { id }))).toEqual({ ok: true });
	expect(await db.select().from(walks)).toHaveLength(0);
});

test('a day lists walks and home accidents together, newest first, and counts them apart', async () => {
	await createWalk({ userId: user.id, peeCount: 2, pooCount: 1, now: k('2026-12-10T08:00') });
	await createAccident({ userId: user.id, place: 'bed', peeCount: 1, pooCount: 0, now: k('2026-12-10T12:00') });
	await createWalk({ userId: user.id, peeCount: 1, pooCount: 0, now: k('2026-12-10T14:00') });
	const [day] = (await page('')).days;
	expect(day).toMatchObject({ count: 2, homeCount: 1 });
	expect(day.entries.map((e: HistoryEntry) => [e.kind, e.time])).toEqual([['walk', '14:00'], ['accident', '12:00'], ['walk', '08:00']]);
	expect(day.entries[1]).toMatchObject({ place: 'bed', userName: 'Олена', peeCount: 1, pooCount: 0 });
});

test('history edits and deletes a home accident', async () => {
	const { accident } = await createAccident({ userId: user.id, place: 'bed', peeCount: 1, pooCount: 0, now: k('2026-12-10T12:00') });
	const id = String(accident.id);
	expect(await actions.editAccident(event(user, { id, happenedAt: '2026-12-10T11:00', place: 'sofa', pee: '1', poo: '1' }))).toEqual({ ok: true });
	expect((await page('')).days[0].entries[0]).toMatchObject({ kind: 'accident', time: '11:00', place: 'sofa', pooCount: 1 });
	expect(await actions.deleteAccident(event(user, { id }))).toEqual({ ok: true });
	expect((await page('')).days).toEqual([]);
});
