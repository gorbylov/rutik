import { expect, test } from 'vitest';
import { cancelExit, comeBack, goOut, outSec, parseLive, startLive } from './live';

const T = 1_800_000_000_000;
const fresh = () => startLive({ clientId: 'abc', stage: 3, probe: false, base: 65, target: 120, now: T });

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
	expect(goOut(startLive({ clientId: 'p', stage: 0, probe: true, base: 10, target: null, now: T }), T).out).toEqual({ t0: T, goal: 0, why: '' });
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
	JSON.stringify({ ...fresh(), target: 0 }),
	JSON.stringify({ ...fresh(), probe: 'no' }),
	JSON.stringify({ ...fresh(), restAt: 'x' }),
	JSON.stringify({ ...fresh(), exits: [{ s: 5, r: 'bad' }] })
])('parseLive rejects %s', (raw) => {
	expect(parseLive(raw)).toBeNull();
});
