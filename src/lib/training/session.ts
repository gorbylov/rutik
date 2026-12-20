import { snapDuration } from './format';
import type { Exit, ExitResult, SessionState } from './types';

export const MAX_EXITS = 40;
export const MAX_EXIT_SEC = 43_200;

const RESULTS: readonly string[] = ['calm', 'tense', 'fail'];

/** Найдовший вдалий вихід; 0, якщо вдалих немає. */
export function longestOk(exits: Exit[]): number {
	return Math.max(0, ...exits.filter((e) => e.r !== 'fail').map((e) => e.s));
}

export function failCount(exits: Exit[]): number {
	return exits.filter((e) => e.r === 'fail').length;
}

export function stateOf(exits: Exit[]): SessionState {
	if (failCount(exits)) return 'З';
	return exits.some((e) => e.r === 'tense') ? 'Н' : 'С';
}

/** Наступний вихід за таблицею з восьми правил специфікації. target === null (пробний) → { s: 0, why: '' }. */
export function nextExit(base: number, target: number | null, exits: Exit[]): { s: number; why: string } {
	if (target === null) return { s: 0, why: '' };
	// Рівень минулого рекорду не вищий за ціль етапу.
	base = Math.min(base, target);
	if (!exits.length) return { s: snapDuration(base * 0.5), why: 'розминка: половина минулого рекорду' };
	const last = exits[exits.length - 1];
	const prev = exits[exits.length - 2];
	const best = longestOk(exits);
	if (last.r === 'fail') {
		const lastOk = exits.findLast((e) => e.r !== 'fail');
		return lastOk
			? { s: lastOk.s, why: 'після зриву: рівень останнього вдалого' }
			: { s: snapDuration(last.s * 0.5), why: 'після зриву: рівень останнього вдалого' };
	}
	if (prev?.r === 'fail') return { s: snapDuration(last.s * 0.6), why: 'ще один легший після зриву' };
	if (last.r === 'tense') return { s: last.s, why: 'було напружено: повторюємо без подовження' };
	if (last.s === best && last.s >= base && exits.length >= 2) return { s: snapDuration(last.s * 0.5), why: 'після довгого короткий' };
	if (failCount(exits)) return { s: snapDuration(best), why: 'після зриву сьогодні без подовження' };
	if (best < base) return { s: snapDuration(base), why: 'рівень минулого рекорду' };
	const grown = snapDuration(Math.min(Math.max(best * 1.15, best + 5), best + 900));
	return grown >= target ? { s: target, why: 'ціль етапу' } : { s: grown, why: 'спокійно, тож на 10–20% довше' };
}

/** Рядок JSON → виходи; null, якщо це не масив із 1–40 об'єктів { s: ціле 1–43200, r: один із трьох }. */
export function parseExits(raw: unknown): Exit[] | null {
	if (typeof raw !== 'string') return null;
	let data: unknown;
	try { data = JSON.parse(raw); } catch { return null; }
	if (!Array.isArray(data) || data.length < 1 || data.length > MAX_EXITS) return null;
	const out: Exit[] = [];
	for (const e of data) {
		if (typeof e !== 'object' || e === null) return null;
		const { s, r } = e as Record<string, unknown>;
		if (typeof s !== 'number' || !Number.isInteger(s) || s < 1 || s > MAX_EXIT_SEC) return null;
		if (typeof r !== 'string' || !RESULTS.includes(r)) return null;
		out.push({ s, r: r as ExitResult });
	}
	return out;
}
