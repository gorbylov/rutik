import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import type { SessionUser } from '../../../lib/server/auth/session';
import { db } from '../../../lib/server/db';
import { gameScores } from '../../../lib/server/db/schema';
import { recordGame } from '../../../lib/server/game/repo';
import { GET, POST } from './+server';

let yuriy: SessionUser;
let olena: SessionUser;
const now = new Date('2026-12-16T10:00:00Z');

const ev = (user: SessionUser) => ({ locals: { user } }) as never;
const post = (user: SessionUser, body: string) =>
	({
		locals: { user },
		request: new Request('http://localhost/game/scores', { method: 'POST', body, headers: { 'content-type': 'application/json' } })
	}) as never;

beforeEach(async () => {
	await resetDb();
	const y = await addUser('yuriy@example.com', 'Юрій');
	const o = await addUser('olena@example.com', 'Олена');
	yuriy = { id: y, email: 'yuriy@example.com', displayName: 'Юрій', pictureUrl: null };
	olena = { id: o, email: 'olena@example.com', displayName: 'Олена', pictureUrl: null };
});

test('GET lists players with me marked', async () => {
	await recordGame(olena.id, 41, now);
	const res = await GET(ev(yuriy));
	expect(res.headers.get('cache-control')).toBe('no-store');
	expect(await res.json()).toEqual({ rows: [{ name: 'Олена', best: 41, me: false }] });
	expect(await (await GET(ev(olena))).json()).toEqual({ rows: [{ name: 'Олена', best: 41, me: true }] });
});

test('POST records the game and returns the table', async () => {
	const res = await POST(post(yuriy, '{"score":12}'));
	expect(res.status).toBe(200);
	expect(await res.json()).toEqual({ rows: [{ name: 'Юрій', best: 12, me: true }], newBest: true });
});

test.each(['', 'not json', '{}', '{"score":"12"}', '{"score":1.5}', '{"score":-1}', '{"score":10000}', '[]', 'null'])(
	'POST %s is rejected and changes nothing',
	async (body) => {
		const res = await POST(post(yuriy, body));
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({ message: 'Невірний рахунок.' });
		expect(await db.select().from(gameScores)).toHaveLength(0);
	}
);
