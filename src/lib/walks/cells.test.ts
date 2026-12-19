import { expect, test } from 'vitest';
import { dayCells, type DayCell } from './cells';
import { nextWalk } from './forecast';
import { S, history, k, w } from './testkit';
import { fmtTime } from './time';

const kinds = (cells: DayCell[]) => cells.map((c) => c.kind);
const at = (c: DayCell) => (c.kind === 'expected' ? fmtTime(c.at, S.tz) : null);

test('no walks yet: three expected cells, the first is the forecast', () => {
	const walks = history(14), now = k('2026-12-11T07:00');
	const cells = dayCells(walks, now, S);
	expect(kinds(cells)).toEqual(['expected', 'expected', 'expected']);
	expect(cells[0]).toEqual({ kind: 'expected', at: nextWalk(walks, now, S).at, slot: 0 });
	expect(cells.slice(1).map(at)).toEqual(['14:10', '20:10']);
});
test('walks fill cells in time order, the rest are expected', () => {
	const morning = w('2026-12-11T07:50'), day = w('2026-12-11T14:05');
	const cells = dayCells([...history(14), day, morning], k('2026-12-11T16:30'), S);
	expect(cells.slice(0, 2)).toEqual([{ kind: 'walk', walk: morning }, { kind: 'walk', walk: day }]);
	expect(kinds(cells)).toEqual(['walk', 'walk', 'expected']);
});
test('skipped morning: one walk, one expected, one none', () => {
	const cells = dayCells([...history(14), w('2026-12-11T14:05')], k('2026-12-11T15:00'), S);
	expect(kinds(cells)).toEqual(['walk', 'expected', 'none']);
});
test('forecast already on tomorrow: remaining cells are none', () => {
	const cells = dayCells([...history(14), w('2026-12-11T20:30')], k('2026-12-11T21:00'), S);
	expect(kinds(cells)).toEqual(['walk', 'none', 'none']);
});
test('a fourth walk adds a fourth cell and no expected ones', () => {
	const today = ['07:50', '12:00', '16:00', '20:30'].map((t) => w(`2026-12-11T${t}`));
	expect(kinds(dayCells([...history(14), ...today], k('2026-12-11T21:00'), S))).toEqual(['walk', 'walk', 'walk', 'walk']);
});
test('yesterday walks are not in today cells', () => {
	const cells = dayCells(history(14), k('2026-12-11T07:00'), S);
	expect(cells.some((c) => c.kind === 'walk')).toBe(false);
});
const slots = (cells: DayCell[]) => cells.map((c) => (c.kind === 'expected' ? c.slot : null));
test('expected cells carry their slot', () => {
	expect(slots(dayCells(history(14), k('2026-12-11T07:00'), S))).toEqual([0, 1, 2]);
	expect(slots(dayCells([...history(14), w('2026-12-11T07:50')], k('2026-12-11T09:00'), S))).toEqual([null, 1, 2]);
	expect(slots(dayCells([...history(14), w('2026-12-11T14:05')], k('2026-12-11T15:00'), S))).toEqual([null, 2, null]);
});
