import { expect, test, vi } from 'vitest';
import type { DayCell } from '../../walks/cells';
import { S, k } from '../../walks/testkit';
import { toCellView } from './view';

const expected: DayCell = { kind: 'expected', slot: 2, at: k('2026-12-11T20:10') };

test('an expected cell carries the name and mine flag from the lookup, for its own slot', () => {
	const who = vi.fn(() => ({ name: 'Юра', mine: true }));
	const view = toCellView(expected, new Map(), S, who);
	expect(who).toHaveBeenCalledWith(2);
	expect(view).toMatchObject({ kind: 'expected', who: 'Юра', mine: true });
});

test('an expected cell with no owner has no name and is not mine', () => {
	const view = toCellView(expected, new Map(), S, () => null);
	expect(view).toMatchObject({ kind: 'expected', who: null, mine: false });
});

test('a none cell is returned as is', () => {
	const none: DayCell = { kind: 'none' };
	expect(toCellView(none, new Map(), S, () => null)).toBe(none);
});
