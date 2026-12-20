import { expect, test } from 'vitest';
import { cancelExit, comeBack, expireExit, goOut, isStale, outSec, parseLive, startLive } from './live';
import { MAX_EXIT_SEC } from './session';

const T = 1_800_000_000_000;
const ID = '11111111-1111-4111-8111-111111111111';
const fresh = () => startLive({ clientId: ID, stage: 3, probe: false, base: 65, target: 120, now: T });

test('a session step by step', () => {
	let l = goOut(fresh(), T + 1000);
	expect(l.out).toEqual({ t0: T + 1000, goal: 35, why: 'розминка: половина минулого рекорду' });
	expect(outSec(l, T + 13_400)).toBe(12);
	l = comeBack(l, 'calm', T + 36_400);
	expect(l).toMatchObject({ exits: [{ s: 35, r: 'calm' }], out: null, restAt: T + 36_400 });
	expect(goOut(l, T + 90_000).out?.goal).toBe(70);
});
test('a clock that went backwards still records one second', () => {
	expect(comeBack(goOut(fresh(), T), 'fail', T - 5000).exits).toEqual([{ s: 1, r: 'fail' }]);
});
test('cancelExit drops the running exit only', () => {
	const l = comeBack(goOut(fresh(), T), 'calm', T + 30_000);
	expect(cancelExit(goOut(l, T + 60_000))).toEqual(l);
});
test('comeBack without a running exit changes nothing', () => {
	const l = fresh();
	expect(comeBack(l, 'calm', T)).toBe(l);
});
test('a probe has no plan', () => {
	expect(goOut(startLive({ clientId: ID, stage: 0, probe: true, base: 10, target: null, now: T }), T).out).toEqual({ t0: T, goal: 0, why: '' });
});
test('outSec is zero without an exit and never negative', () => {
	expect(outSec(fresh(), T)).toBe(0);
	expect(outSec(goOut(fresh(), T), T - 1000)).toBe(0);
});
test('parseLive round-trips', () => {
	const l = goOut(fresh(), T);
	expect(parseLive(JSON.stringify(l))).toEqual(l);
});
test.each([
	null, '', 'x', '[]', '{}', '{"clientId":"a"}',
	JSON.stringify({ ...fresh(), exits: [{ s: 0, r: 'calm' }] }),
	JSON.stringify({ ...fresh(), exits: 'no' }),
	JSON.stringify({ ...fresh(), out: { t0: 'x' } }),
	JSON.stringify({ ...fresh(), stage: 9 }),
	JSON.stringify({ ...fresh(), clientId: '' }),
	JSON.stringify({ ...fresh(), clientId: 'abc' }),
	JSON.stringify({ ...fresh(), startedAt: -1 }),
	JSON.stringify({ ...fresh(), startedAt: 1.5 }),
	JSON.stringify({ ...fresh(), target: 0 }),
	JSON.stringify({ ...fresh(), probe: 'no' }),
	JSON.stringify({ ...fresh(), restAt: 'x' }),
	JSON.stringify({ ...fresh(), exits: [{ s: 5, r: 'bad' }] })
])('parseLive rejects %s', (raw) => {
	expect(parseLive(raw)).toBeNull();
});

test('startedAt is set at the first goOut only', () => {
	const l = goOut(fresh(), T + 5000);
	expect(l.startedAt).toBe(T + 5000);
	const b = comeBack(l, 'calm', T + 40_000);
	expect(goOut(b, T + 90_000).startedAt).toBe(T + 5000);
});
test('a cancelled first exit keeps the later start', () => {
	const l = goOut(cancelExit(goOut(fresh(), T + 1000)), T + 9000);
	expect(l.startedAt).toBe(T + 9000);
});
test('comeBack clamps the duration to the maximum', () => {
	expect(comeBack(goOut(fresh(), T), 'calm', T + (MAX_EXIT_SEC + 5000) * 1000).exits).toEqual([{ s: MAX_EXIT_SEC, r: 'calm' }]);
});
test('expireExit cancels an exit older than the maximum only', () => {
	const l = goOut(fresh(), T);
	expect(expireExit(l, T + MAX_EXIT_SEC * 1000).out).not.toBeNull();
	expect(expireExit(l, T + MAX_EXIT_SEC * 1000 + 1).out).toBeNull();
	expect(expireExit(fresh(), T + 1e12)).toEqual(fresh());
});
test('isStale: never-started record or another stage without exits', () => {
	const d = { stage: 3 };
	expect(isStale(fresh(), d)).toBe(true);
	expect(isStale(goOut(fresh(), T), d)).toBe(false);
	expect(isStale(goOut(fresh(), T), { stage: 4 })).toBe(true);
	const done = comeBack(goOut(fresh(), T), 'calm', T + 30_000);
	expect(isStale(done, { stage: 4 })).toBe(false);
	expect(isStale(done, d)).toBe(false);
});
