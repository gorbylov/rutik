// Модель читання тренування «Сам удома»: усе, що показують екрани /alone.
import { config } from '../config';
import { people } from '../schedule/repo';
import { recentWalks } from '../walks/repo';
import { fmtDuration } from '../../training/format';
import { baseLevel, counted, cuesPass, hintOf, probesAgree, streak as streakOf, threshold, twoCleanWeeks } from '../../training/progress';
import type { Cue, Hint, Past } from '../../training/progress';
import { failCount, longestOk, stateOf } from '../../training/session';
import { STAGES, targetOf } from '../../training/stages';
import type { Exit, SessionState } from '../../training/types';
import { dogDate, fmtTime } from '../../walks/time';
import { checkedItems, getState, listSessions, recentCues } from './repo';
import type { SessionRow } from './repo';

export type SessionView = {
	id: number; stage: number; by: string; date: string;
	/** 'сьогодні' або 'ДД.ММ'. */ day: string;
	exits: Exit[]; longest: number; fails: number; state: SessionState;
	/** Пробна сесія (етап 0). */ probe: boolean;
};
export type Overview = {
	stage: number; goalSec: number; cut: boolean; target: number | null;
	/** Сесії поточного етапу, від старих до нових (уся історія, не лише залікові). */
	stageSessions: SessionView[];
	last: SessionView | null;
	streak: number; base: number; threshold: number | null; probes: number[];
	hint: Hint;
	/** Умови поточного етапу в порядку показу: спершу авто, потім галочки. item — номер галочки для ?/check. */
	checks: { text: string; auto: boolean; on: boolean; item: number | null }[];
	canAdvance: boolean;
	/** Три останні дні сигналів плюс сьогоднішній (навіть порожній) останнім. */
	cues: { date: string; day: string; ok: number; total: number; good: boolean }[];
	/** Час останньої сьогоднішньої прогулянки 'ГГ:ХХ' або null. */
	lastWalkToday: string | null;
	/** Ім'я іншої людини або null, якщо людина одна. */
	partner: string | null;
};

/** Етап із поля форми: ціле 0–7 або null. Спільний розбір для /alone і /alone/stages. */
export function parseStage(v: unknown): number | null {
	return typeof v === 'string' && /^[0-7]$/.test(v) ? Number(v) : null;
}

const dayLabel = (date: string, today: string) => (date === today ? 'сьогодні' : `${date.slice(8, 10)}.${date.slice(5, 7)}`);

export function viewOf(r: SessionRow, today: string): SessionView {
	const date = dogDate(r.startedAt, config.settings);
	return {
		id: r.id, stage: r.stage, by: r.userName, date, day: dayLabel(date, today), exits: r.exits,
		longest: longestOk(r.exits), fails: failCount(r.exits), state: stateOf(r.exits), probe: r.stage === 0
	};
}

export const pastOf = (r: SessionRow): Past => ({
	stage: r.stage, startedAt: r.startedAt, date: dogDate(r.startedAt, config.settings), exits: r.exits
});

/** Ім'я першої іншої людини за id або null. */
export async function partnerOf(userId: number): Promise<string | null> {
	return (await people()).find((p) => p.id !== userId)?.name ?? null;
}

/** Усі сесії від нових до старих. */
export async function allSessions(now: Date): Promise<SessionView[]> {
	const today = dogDate(now, config.settings);
	return (await listSessions()).map((r) => viewOf(r, today)).reverse();
}

export async function overview(userId: number, now: Date): Promise<Overview> {
	const s = config.settings;
	const today = dogDate(now, s);
	const state = await getState(now);
	const { stage, goalSec, cut, stageSince } = state;
	const def = STAGES[stage];
	const target = targetOf(stage, goalSec);
	const [rows, cueRows, items, walks, partner] = await Promise.all([
		listSessions(), recentCues(4), checkedItems(stage), recentWalks(now, s), partnerOf(userId)
	]);
	const pasts = rows.map(pastOf);
	const probes = rows.filter((r) => r.stage === 0).map((r) => r.exits[0].s);
	const stageRows = rows.filter((r) => r.stage === stage);
	const stageSessions = stageRows.map((r) => viewOf(r, today));
	const last = stageSessions.at(-1) ?? null;
	const list = counted(pasts, stage, stageSince);
	const streak = target === null ? 0 : streakOf(list, target);

	const auto: { text: string; on: boolean }[] = [];
	if (stage === 0) auto.push({ text: 'Поріг виміряний щонайменше 2 рази, і результати близькі', on: probesAgree(probes) });
	if (stage === 1) auto.push({ text: 'Не встає на ключі, куртку, взуття: 9 з 10 повторів, 3 дні поспіль', on: cuesPass(cueRows, today) });
	if (stage >= 2 && stage <= 6 && target !== null) auto.push({ text: `${fmtDuration(target)} спокійно, 3 сесії поспіль`, on: streak >= 3 });
	if (stage === 6) auto.push({ text: '2 тижні без зривів', on: twoCleanWeeks(list, stageSince, now) });
	const checks = [
		...auto.map((a) => ({ text: a.text, auto: true, on: a.on, item: null as number | null })),
		...def.manual.map((text, item) => ({ text, auto: false, on: items.includes(item), item: item as number | null }))
	];
	const allChecks = checks.every((c) => c.on);

	const cueViews = (c: Cue) => ({ date: c.date, day: dayLabel(c.date, today), ok: c.ok, total: c.total, good: c.total >= 10 && c.ok / c.total >= 0.9 });
	const todayCue = cueRows.find((c) => c.date === today) ?? { date: today, ok: 0, total: 0 };
	const cues = [...cueRows.filter((c) => c.date < today).slice(-3), todayCue].map(cueViews);

	const lastWalk = walks.findLast((w) => dogDate(w.walkedAt, s) === today);
	return {
		stage, goalSec, cut, target, stageSessions, last, streak,
		base: baseLevel(pasts, probes, cut), threshold: threshold(probes), probes,
		hint: hintOf({ stage, kind: def.kind, target, cut, list: pasts, lastOk: last?.longest ?? 0, allChecks, since: stageSince, now }),
		checks, canAdvance: allChecks && stage < 7, cues,
		lastWalkToday: lastWalk ? fmtTime(lastWalk.walkedAt, s.tz) : null,
		partner
	};
}
