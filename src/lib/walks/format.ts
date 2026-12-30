// Тексти: позначки, проміжки часу, повідомлення Slack. Чисті функції.
import { MIN, addDays, dogDate, fmtTime } from './time';
import type { Settings, Walk } from './types';

type Counts = { peeCount: number; pooCount: number };

const PEE = '💦';
const POO = '💩';

/** Кількість показується кількістю емодзі: '💦💦 💩'. */
export function marks(w: Counts): string {
	return [PEE.repeat(w.peeCount), POO.repeat(w.pooCount)].filter(Boolean).join(' ');
}

export function marksText(w: Counts): string {
	if (w.peeCount && w.pooCount) return marks(w);
	if (w.peeCount) return `${PEE.repeat(w.peeCount)}, без ${POO}`;
	if (w.pooCount) return `${POO.repeat(w.pooCount)}, без ${PEE}`;
	return `без ${PEE} і ${POO}`;
}

export function marksLabel(w: Counts): string {
	return `пісь: ${w.peeCount}, как: ${w.pooCount}`;
}

export function plural(n: number, one: string, few: string, many: string): string {
	const d = n % 10;
	const dd = n % 100;
	const form = d === 1 && dd !== 11 ? one : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
	return `${n} ${form}`;
}

/** «4 години 20 хвилин»; менше години: лише хвилини. */
export function sinceText(ms: number): string {
	const total = Math.max(0, Math.floor(ms / MIN));
	const hours = Math.floor(total / 60);
	const minutes = plural(total % 60, 'хвилину', 'хвилини', 'хвилин');
	return hours ? `${plural(hours, 'годину', 'години', 'годин')} ${minutes}` : minutes;
}

export function dayTitle(date: string, now: Date, s: Settings): string {
	const today = dogDate(now, s);
	if (date === today) return 'Сьогодні';
	if (date === addDays(today, -1)) return 'Вчора';
	return new Intl.DateTimeFormat('uk-UA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
		.format(new Date(`${date}T12:00:00Z`));
}

export function ago(ts: Date, now: Date, s: Settings): string {
	const minutes = Math.floor((now.getTime() - ts.getTime()) / MIN);
	if (minutes < 1) return 'щойно';
	if (minutes < 60) return `${minutes} хв тому`;
	if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} год тому`;
	return `${dayTitle(dogDate(ts, s), now, s).toLowerCase()} о ${fmtTime(ts, s.tz)}`;
}

export function slackWalkText(w: Walk, userName: string, s: Settings): string {
	return `🐕 Рутіка вигуляно о ${fmtTime(w.walkedAt, s.tz)} · ${userName} · ${marksText(w)}`;
}

export function slackReminderText(last: Walk | null, now: Date, s: Settings, turn: string | null = null): string {
	const head = turn ? `⏰ Час вигуляти Рутіка. Черга: ${turn}.` : '⏰ Час вигуляти Рутіка.';
	if (!last) return head;
	return `${head} Остання прогулянка була о ${fmtTime(last.walkedAt, s.tz)} (${ago(last.walkedAt, now, s)}).`;
}
