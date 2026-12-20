import { failCount, longestOk, stateOf } from './session';
import { quipSafe, STAGE_QUIP } from './texts';
import type { Exit } from './types';

/** Сесія, як її бачать правила: date — «собачий день» початку. Списки завжди від старих до нових. */
export type Past = { stage: number; startedAt: Date; date: string; exits: Exit[] };
export type Cue = { date: string; ok: number; total: number };
export const DAY_MS = 86_400_000;

/** Менший із двох останніх вимірів; null без вимірів. probes — секунди, від старих до нових. */
export function threshold(probes: number[]): number | null {
	return probes.length ? Math.min(...probes.slice(-2)) : null;
}

/** Останні два виміри близькі: більший ≤ 1,5 × менший. */
export function probesAgree(probes: number[]): boolean {
	if (probes.length < 2) return false;
	const [a, b] = probes.slice(-2);
	return Math.max(a, b) <= 1.5 * Math.min(a, b);
}

/** Робочий рівень: найдовший вдалий останньої сесії етапів 2–7; інакше 0,8 × поріг; інакше 10. З cut — ще × 0,6. Не округлюється. */
export function baseLevel(sessions: Past[], probes: number[], cut: boolean): number {
	const last = sessions.findLast((s) => s.stage >= 2);
	const ok = last ? longestOk(last.exits) : 0;
	const th = threshold(probes);
	const level = ok > 0 ? ok : th !== null ? th * 0.8 : 10;
	return cut ? level * 0.6 : level;
}

/** Залікові сесії: stage збігається і startedAt ≥ since. */
export function counted(sessions: Past[], stage: number, since: Date): Past[] {
	return sessions.filter((s) => s.stage === stage && s.startedAt >= since);
}

/** Скільки останніх залікових сесій поспіль мають стан С і найдовший вдалий ≥ target; не більше 3. */
export function streak(list: Past[], target: number): number {
	let n = 0;
	for (let i = list.length - 1; i >= 0 && n < 3; i--) {
		if (stateOf(list[i].exits) !== 'С' || longestOk(list[i].exits) < target) break;
		n++;
	}
	return n;
}

/** Дві останні залікові сесії зі зривами. */
export function twoFails(list: Past[]): boolean {
	return list.length >= 2 && list.slice(-2).every((s) => failCount(s.exits) > 0);
}

const best = (list: Past[]) => Math.max(0, ...list.map((s) => longestOk(s.exits)));

/** Три тижні без прогресу (правило 4 «одного рядка» специфікації). */
export function plateau(list: Past[], since: Date, now: Date): boolean {
	const edge = new Date(now.getTime() - 21 * DAY_MS);
	if (since > edge) return false;
	const recent = list.filter((s) => s.startedAt >= edge);
	const before = list.filter((s) => s.startedAt < edge);
	if (!recent.length || !before.length) return false;
	return best(recent) <= best(before);
}

/** Етап 6: в етап увійшли ≥ 14 днів тому, залікові сесії є, за останні 14 днів серед них немає зривів. */
export function twoCleanWeeks(list: Past[], since: Date, now: Date): boolean {
	const edge = new Date(now.getTime() - 14 * DAY_MS);
	if (since > edge || !list.length) return false;
	return list.filter((s) => s.startedAt >= edge).every((s) => failCount(s.exits) === 0);
}

/** Один день: total ≥ 10 і ok/total ≥ 0,9. */
export function cueDayGood(c: Cue): boolean {
	return c.total >= 10 && c.ok / c.total >= 0.9;
}

const dayNo = (d: string) => Date.parse(`${d}T00:00:00Z`) / DAY_MS;

/** Етап 1: три останні зараховані дні йдуть поспіль, у кожному total ≥ 10 і ok/total ≥ 0,9; сьогоднішній день зараховується лише з total ≥ 10. */
export function cuesPass(cues: Cue[], today: string): boolean {
	const days = cues.filter((c) => c.date < today || (c.date === today && c.total >= 10)).slice(-3);
	if (days.length < 3) return false;
	return days.every((c, i) => cueDayGood(c) && (i === 0 || dayNo(c.date) - dayNo(days[i - 1].date) === 1));
}

export type Hint =
	| { kind: 'rollback' } | { kind: 'advance' } | { kind: 'checks' } | { kind: 'plateau' } | { kind: 'cut' }
	| { kind: 'quip'; text: string };

/** Рядок під карткою. Для етапів 0 і 1 завжди quip із текстом етапу з прототипу. */
export function hintOf(a: {
	stage: number; kind: 'probe' | 'cues' | 'exits'; target: number | null; cut: boolean;
	list: Past[]; lastOk: number; allChecks: boolean; since: Date; now: Date;
}): Hint {
	if (a.kind === 'probe') return { kind: 'quip', text: STAGE_QUIP[0] };
	if (a.kind === 'cues') return { kind: 'quip', text: STAGE_QUIP[1] };
	const list = counted(a.list, a.stage, a.since);
	const run = streak(list, a.target ?? Infinity);
	const mid = a.stage >= 2 && a.stage <= 6;
	if (twoFails(list) && !a.cut) return { kind: 'rollback' };
	if (mid && run >= 3 && a.allChecks) return { kind: 'advance' };
	if (mid && run >= 3) return { kind: 'checks' };
	if (plateau(list, a.since, a.now)) return { kind: 'plateau' };
	if (a.cut) return { kind: 'cut' };
	return { kind: 'quip', text: quipSafe(a.lastOk) };
}
