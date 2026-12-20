import { expect, test } from 'vitest';
import { failCount, longestOk, nextExit, parseExits, stateOf } from './session';
import type { Exit } from './types';

const c = (s: number): Exit => ({ s, r: 'calm' }), t = (s: number): Exit => ({ s, r: 'tense' }), f = (s: number): Exit => ({ s, r: 'fail' });
/** Програє сесію: кожен вихід триває рівно за підказкою, результати з рядка 'ccfct'. */
function play(base: number, target: number, results: string): number[] {
	const exits: Exit[] = [], out: number[] = [];
	for (const ch of results) { const p = nextExit(base, target, exits); out.push(p.s); exits.push({ s: p.s, r: ch === 'c' ? 'calm' : ch === 't' ? 'tense' : 'fail' }); }
	return out;
}
test('all calm: warm-up, record level, then long and short alternate', () => {
	expect(play(65, 120, 'ccccccc')).toEqual([35, 70, 35, 80, 40, 90, 45]);
});
test('a fail on the fourth exit', () => { expect(play(65, 120, 'cccfcccc')).toEqual([35, 70, 35, 80, 35, 20, 70, 35]); });
test('a fail on the second exit never returns to the failed level', () => { expect(play(65, 120, 'cfcccc')).toEqual([35, 70, 35, 20, 35, 35]); });
test('a fail with no successful exit before it', () => { expect(nextExit(65, 120, [f(30)]).s).toBe(15); });
test('tense repeats without growth', () => { expect(nextExit(65, 120, [c(35), t(70)])).toEqual({ s: 70, why: 'було напружено: повторюємо без подовження' }); });
test('growth stops at the stage target and is capped at +15 min', () => {
	expect(nextExit(110, 120, [c(55), c(110), c(55)])).toEqual({ s: 120, why: 'ціль етапу' });
	expect(nextExit(7200, 14400, [c(3600), c(7200), c(3600)]).s).toBe(8100);
});
test('explanations', () => {
	expect(nextExit(65, 120, []).why).toBe('розминка: половина минулого рекорду');
	expect(nextExit(65, 120, [c(35)]).why).toBe('рівень минулого рекорду');
	expect(nextExit(65, 120, [c(35), c(70)]).why).toBe('після довгого короткий');
	expect(nextExit(65, 120, [c(35), c(70), c(35)]).why).toBe('спокійно, тож на 10–20% довше');
	expect(nextExit(65, 120, [c(35), f(70)]).why).toBe('після зриву: рівень останнього вдалого');
	expect(nextExit(65, 120, [c(35), f(70), c(35)]).why).toBe('ще один легший після зриву');
	expect(nextExit(65, 120, [c(35), f(70), c(35), c(20)]).why).toBe('після зриву сьогодні без подовження');
});
test('probe has no plan', () => { expect(nextExit(10, null, [])).toEqual({ s: 0, why: '' }); });
test('longestOk, failCount, stateOf', () => {
	expect([longestOk([c(20), f(50), t(30)]), longestOk([f(9)]), failCount([c(20), f(50), f(5)])]).toEqual([30, 0, 2]);
	expect([stateOf([c(1)]), stateOf([c(1), t(2)]), stateOf([t(2), f(3)])]).toEqual(['С', 'Н', 'З']);
});
test('parseExits accepts a valid list', () => { expect(parseExits('[{"s":35,"r":"calm"},{"s":70,"r":"fail"}]')).toEqual([c(35), f(70)]); });
test.each(['', 'x', '{}', '[]', '[{"s":0,"r":"calm"}]', '[{"s":43201,"r":"calm"}]', '[{"s":1.5,"r":"calm"}]', '[{"s":5,"r":"ok"}]', '[{"s":5}]', '[5]', JSON.stringify(Array(41).fill({ s: 5, r: 'calm' })), null, 7])('parseExits rejects %s', (raw) => {
	expect(parseExits(raw)).toBeNull();
});

test('base level is capped by the stage target', () => {
	expect(nextExit(300, 120, []).s).toBe(60);
	expect(nextExit(300, 120, [c(60)])).toEqual({ s: 120, why: 'рівень минулого рекорду' });
});
