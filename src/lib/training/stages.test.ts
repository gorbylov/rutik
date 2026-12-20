import { expect, test } from 'vitest';
import { STAGES, rangeOf, targetOf } from './stages';

test('stage table', () => {
	expect(STAGES.map((x) => x.kind)).toEqual(['probe', 'cues', 'exits', 'exits', 'exits', 'exits', 'exits', 'exits']);
	expect(STAGES.map((x) => x.manual.length)).toEqual([3, 2, 0, 1, 1, 1, 0, 0]);
	expect([0, 1, 2, 3, 4, 5, 6, 7].map((n) => targetOf(n, 7200))).toEqual([null, null, 300, 120, 600, 1800, 7200, 7200]);
	expect(rangeOf(6, 7200)).toBe('30 хв → 2 год');
});
