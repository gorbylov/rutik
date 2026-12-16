import { expect, test } from 'vitest';
import { doubleTap } from './doubleTap';

test('two taps within 350 ms fire, slower ones do not', () => {
	const tap = doubleTap();
	expect(tap(1000)).toBe(false); expect(tap(1349)).toBe(true);
	const slow = doubleTap();
	expect(slow(1000)).toBe(false); expect(slow(1350)).toBe(false); expect(slow(1500)).toBe(true);
});

test('three fast taps fire once: the third starts a new pair', () => {
	const tap = doubleTap();
	expect([tap(0), tap(100), tap(200)]).toEqual([false, true, false]);
});
