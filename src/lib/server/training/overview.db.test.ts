import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import type { Exit } from '../../training/types';
import { createWalk } from '../walks/repo';
import { allSessions, overview } from './overview';
import { addCue, saveSession, setCheck, setStage } from './repo';

const NOW = new Date('2026-12-20T10:00:00Z');
const DAY = 86_400_000;
let yuriy: number;
beforeEach(async () => {
	await resetDb();
	yuriy = await addUser('yuriy@example.com', 'Юрчик');
	await addUser('svitlana@example.com', 'Світланка');
});

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const put = (stage: number, daysAgo: number, exits: Exit[]) => {
	const at = new Date(NOW.getTime() - daysAgo * DAY);
	return saveSession({ clientId: uuid(), stage, userId: yuriy, startedAt: at, endedAt: at, exits });
};
const calm = (s: number): Exit[] => [{ s, r: 'calm' }];

test('empty start', async () => {
	expect(await overview(yuriy, NOW)).toMatchObject({ stage: 0, target: null, stageSessions: [], last: null, streak: 0, base: 10, threshold: null, canAdvance: false, partner: 'Світланка', lastWalkToday: null });
});

test('a single user has no partner', async () => {
	await resetDb();
	const only = await addUser('only@example.com', 'Один');
	expect((await overview(only, NOW)).partner).toBeNull();
});

async function stage3() {
	await setStage(3, new Date(NOW.getTime() - 10 * DAY));
	await put(3, 3, calm(120));
	await put(3, 2, calm(125));
	await put(3, 1, calm(130));
}

test('stage 3 with history', async () => {
	await stage3();
	const o = await overview(yuriy, NOW);
	expect(o).toMatchObject({ stage: 3, target: 120, streak: 3, base: 130, hint: { kind: 'checks' }, canAdvance: false });
	expect(o.checks).toEqual([
		{ text: '2 хв спокійно, 3 сесії поспіль', auto: true, on: true, item: null },
		{ text: 'Після повернення заспокоюється менш ніж за 1 хв', auto: false, on: false, item: 0 }
	]);
	expect(o.last).toMatchObject({ longest: 130, fails: 0, state: 'С', by: 'Юрчик', probe: false });
	await setCheck(3, 0, true);
	expect(await overview(yuriy, NOW)).toMatchObject({ canAdvance: true, hint: { kind: 'advance' } });
});

test('going back a stage does not count old sessions but still shows them', async () => {
	await stage3();
	await setCheck(3, 0, true);
	await setStage(4, new Date(NOW.getTime() - 12 * 3_600_000));
	await setStage(3, NOW);
	const o = await overview(yuriy, NOW);
	expect(o).toMatchObject({ stage: 3, streak: 0, canAdvance: false, base: 130 });
	expect(o.stageSessions).toHaveLength(3);
	expect(o.checks.every((c) => !c.on)).toBe(true);
});

test('probes give the threshold and the stage 0 condition', async () => {
	await put(0, 2, [{ s: 28, r: 'fail' }]);
	await put(0, 1, [{ s: 33, r: 'fail' }]);
	expect(await overview(yuriy, NOW)).toMatchObject({ threshold: 28, probes: [28, 33], base: 28 * 0.8 });
	expect((await overview(yuriy, NOW)).checks[0]).toMatchObject({ auto: true, on: true });
});

test('day labels', async () => {
	await put(3, 0, calm(30));
	await put(3, 7, calm(30));
	expect((await allSessions(NOW)).map((s) => s.day)).toEqual(['сьогодні', '13.12']);
});

test('cues: three past days plus an empty today last', async () => {
	for (const date of ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']) await addCue(date, true);
	const o = await overview(yuriy, NOW);
	expect(o.cues.map((c) => c.date)).toEqual(['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
	expect(o.cues.at(-1)).toMatchObject({ day: 'сьогодні', ok: 0, total: 0, good: false });
});

test('last walk today', async () => {
	await createWalk({ userId: yuriy, peeCount: 1, pooCount: 0, now: new Date() });
	const o = await overview(yuriy, new Date());
	expect(o.lastWalkToday).toMatch(/^\d{2}:\d{2}$/);
});
