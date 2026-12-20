import { expect, test } from 'vitest';
import { fmtClock, fmtDuration, snapDuration } from './format';

test('fmtDuration', () => {
	expect([45, 60, 65, 600, 3600, 5400, 14400].map(fmtDuration)).toEqual(['45 с', '1 хв', '1 хв 5 с', '10 хв', '1 год', '1 год 30 хв', '4 год']);
});
test('fmtClock', () => {
	expect([7, 760, 3665].map(fmtClock)).toEqual(['0:07', '12:40', '61:05']);
});
test('snapDuration', () => {
	expect([3, 32, 33, 65, 74, 610, 1000].map(snapDuration)).toEqual([5, 30, 35, 70, 70, 600, 1020]);
});
