import { expect, test } from 'vitest';
import { baseLevel, counted, cuesPass, DAY_MS, hintOf, plateau, probesAgree, streak, threshold, twoCleanWeeks, twoFails, type Past } from './progress';
import { STAGE_QUIP } from './texts';

const NOW = new Date('2026-12-20T12:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * DAY_MS); // n днів тому
/** Сесія n днів тому: 'c120 f70 t30' → виходи. */
function ses(daysAgo: number, stage: number, spec: string): Past {
	const exits = spec.split(' ').map((x) => ({ s: +x.slice(1), r: ({ c: 'calm', t: 'tense', f: 'fail' } as const)[x[0] as 'c' | 't' | 'f'] }));
	const at = day(daysAgo);
	return { stage, startedAt: at, date: at.toISOString().slice(0, 10), exits };
}
test('threshold and agreement use the last two probes', () => {
	expect([threshold([]), threshold([28]), threshold([5, 33, 28])]).toEqual([null, 28, 28]);
	expect([probesAgree([28]), probesAgree([5, 33, 28]), probesAgree([20, 31])]).toEqual([false, true, false]);
});
test('baseLevel', () => {
	expect(baseLevel([], [], false)).toBe(10);
	expect(baseLevel([], [30], false)).toBe(24);
	expect(baseLevel([ses(2, 3, 'c40 c65'), ses(1, 0, 'f20')], [30], false)).toBe(65);
	expect(baseLevel([ses(2, 3, 'c40 c65')], [30], true)).toBeCloseTo(39);
});
test('streak counts only calm sessions at target since stage entry', () => {
	const all = [ses(9, 3, 'c120'), ses(3, 3, 'c120'), ses(2, 3, 'c125'), ses(1, 3, 'c130')];
	expect(streak(counted(all, 3, day(10)), 120)).toBe(3);
	expect(streak(counted(all, 3, day(2.5)), 120)).toBe(2);          // увійшли в етап пізніше
	expect(streak([ses(3, 3, 'c120'), ses(2, 3, 'c120 t60'), ses(1, 3, 'c120')], 120)).toBe(1);
	expect(streak([ses(2, 3, 'c120'), ses(1, 3, 'c110')], 120)).toBe(0);
	expect(counted([ses(1, 4, 'c120')], 3, day(10))).toEqual([]);
});
test('twoFails', () => {
	expect(twoFails([ses(2, 3, 'c30 f60'), ses(1, 3, 'f65 c30')])).toBe(true);
	expect(twoFails([ses(2, 3, 'c30 f60'), ses(1, 3, 'c30')])).toBe(false);
	expect(twoFails([ses(1, 3, 'f60')])).toBe(false);
});
test('plateau', () => {
	const flat = [ses(30, 3, 'c60'), ses(10, 3, 'c55'), ses(2, 3, 'c60')];
	expect(plateau(flat, day(40), NOW)).toBe(true);
	expect(plateau([...flat, ses(1, 3, 'c70')], day(40), NOW)).toBe(false); // є прогрес
	expect(plateau(flat, day(15), NOW)).toBe(false);                        // в етапі менше 21 дня
	expect(plateau([ses(30, 3, 'c60')], day(40), NOW)).toBe(false);         // за останні 21 день сесій не було
	expect(plateau([ses(10, 3, 'c55')], day(40), NOW)).toBe(false);         // нема з чим порівняти
});
test('twoCleanWeeks', () => {
	expect(twoCleanWeeks([ses(20, 6, 'c3600'), ses(3, 6, 'c5000')], day(21), NOW)).toBe(true);
	expect(twoCleanWeeks([ses(20, 6, 'c3600'), ses(3, 6, 'f5000')], day(21), NOW)).toBe(false);
	expect(twoCleanWeeks([ses(3, 6, 'c5000')], day(10), NOW)).toBe(false);
	expect(twoCleanWeeks([], day(21), NOW)).toBe(false);
});
test('cuesPass', () => {
	const good = [{ date: '2026-12-17', ok: 9, total: 10 }, { date: '2026-12-18', ok: 10, total: 10 }, { date: '2026-12-19', ok: 11, total: 12 }];
	expect(cuesPass(good, '2026-12-20')).toBe(true);
	expect(cuesPass([...good, { date: '2026-12-20', ok: 2, total: 4 }], '2026-12-20')).toBe(true);   // сьогодні ще не добрано
	expect(cuesPass([...good, { date: '2026-12-20', ok: 8, total: 10 }], '2026-12-20')).toBe(false); // сьогодні зараховано й провалено
	expect(cuesPass([good[0], good[2], { date: '2026-12-20', ok: 10, total: 10 }], '2026-12-20')).toBe(false); // пропущено день
	expect(cuesPass(good.slice(1), '2026-12-20')).toBe(false);
});
test('hintOf priority', () => {
	const base = { stage: 3, kind: 'exits' as const, target: 120, cut: false, lastOk: 65, allChecks: false, since: day(40), now: NOW };
	const fails = [ses(2, 3, 'f60'), ses(1, 3, 'f60')], three = [ses(3, 3, 'c120'), ses(2, 3, 'c120'), ses(1, 3, 'c120')];
	expect(hintOf({ ...base, list: fails }).kind).toBe('rollback');
	expect(hintOf({ ...base, list: fails, cut: true }).kind).toBe('cut');
	expect(hintOf({ ...base, list: three, allChecks: true }).kind).toBe('advance');
	expect(hintOf({ ...base, list: three }).kind).toBe('checks');
	expect(hintOf({ ...base, stage: 7, list: three, allChecks: true }).kind).toBe('quip');
	expect(hintOf({ ...base, list: [ses(30, 3, 'c60'), ses(2, 3, 'c60')] }).kind).toBe('plateau');
	expect(hintOf({ ...base, list: [] })).toEqual({ kind: 'quip', text: 'Сміття винести вже можна. Бігом і без розмов із сусідами.' });
	expect(hintOf({ ...base, stage: 0, kind: 'probe', target: null, list: [] })).toEqual({ kind: 'quip', text: STAGE_QUIP[0] });
	expect(hintOf({ ...base, stage: 1, kind: 'cues', target: null, list: [] })).toEqual({ kind: 'quip', text: STAGE_QUIP[1] });
});
