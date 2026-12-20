import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import type { Exit } from '../../training/types';
import { addCue, checkedItems, deleteSession, getState, listSessions, recentCues, saveSession, setCheck, setCut, setGoal, setStage } from './repo';

let yuriy: number;
beforeEach(async () => {
	await resetDb();
	yuriy = await addUser('yuriy@example.com', 'Юрчик');
	await addUser('svitlana@example.com', 'Світланка');
});

const NOW = new Date('2026-12-20T10:00:00Z');
const UUID = '11111111-1111-4111-8111-111111111111', UUID2 = '22222222-2222-4222-8222-222222222222';
const exits = [{ s: 35, r: 'calm' }, { s: 70, r: 'fail' }] as Exit[];
const one = (over = {}) => ({ clientId: UUID, stage: 3, userId: yuriy, startedAt: NOW, endedAt: NOW, exits, ...over });

test('getState creates the row once', async () => {
	expect(await getState(NOW)).toEqual({ stage: 0, goalSec: 14400, cut: false, stageSince: NOW });
	expect((await getState(new Date(NOW.getTime() + 5000))).stageSince).toEqual(NOW);
});
test('setStage resets cut, entry time and the new stage checks only', async () => {
	await getState(NOW); await setCut(true, NOW); await setCheck(3, 0, true); await setCheck(4, 0, true);
	const later = new Date(NOW.getTime() + 60_000);
	await setStage(4, later);
	expect(await getState(later)).toMatchObject({ stage: 4, cut: false, stageSince: later });
	expect([await checkedItems(3), await checkedItems(4)]).toEqual([[0], []]);
});
test('setGoal', async () => { await getState(NOW); await setGoal(7200, NOW); expect((await getState(NOW)).goalSec).toBe(7200); });
test('writes create the state row without a prior getState', async () => {
	await setGoal(7200, NOW);
	expect(await getState(NOW)).toMatchObject({ goalSec: 7200, stage: 0 });
});
test('saveSession stores exits and clears cut', async () => {
	await getState(NOW); await setCut(true, NOW);
	expect(await saveSession(one())).toMatchObject({ created: true });
	expect(await listSessions()).toMatchObject([{ stage: 3, userId: yuriy, userName: 'Юрчик', startedAt: NOW, exits }]);
	expect((await getState(NOW)).cut).toBe(false);
});
test('the same client id is saved once', async () => {
	const first = await saveSession(one());
	await setCut(true, NOW);
	expect(await saveSession(one({ exits: [{ s: 5, r: 'calm' }] }))).toEqual({ id: first.id, created: false });
	expect(await listSessions()).toHaveLength(1);
	expect((await getState(NOW)).cut).toBe(true); // повтор нічого не міняє
});
test('listSessions is oldest first; deleteSession', async () => {
	const b = await saveSession(one({ clientId: UUID2, startedAt: new Date(NOW.getTime() - 86_400_000) }));
	const a = await saveSession(one());
	expect((await listSessions()).map((x) => x.id)).toEqual([b.id, a.id]);
	expect([await deleteSession(a.id), await deleteSession(a.id)]).toEqual([true, false]);
});
test('checks toggle idempotently', async () => {
	await setCheck(3, 0, true); await setCheck(3, 0, true); await setCheck(0, 2, true); await setCheck(0, 1, true);
	expect([await checkedItems(3), await checkedItems(0)]).toEqual([[0], [1, 2]]);
	await setCheck(3, 0, false); await setCheck(3, 0, false);
	expect(await checkedItems(3)).toEqual([]);
});
test('cues accumulate per day', async () => {
	await addCue('2026-12-19', true); await addCue('2026-12-20', true); await addCue('2026-12-20', false);
	expect(await recentCues(5)).toEqual([{ date: '2026-12-19', ok: 1, total: 1 }, { date: '2026-12-20', ok: 1, total: 2 }]);
	expect(await recentCues(1)).toEqual([{ date: '2026-12-20', ok: 1, total: 2 }]);
});
