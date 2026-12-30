// Стани подій, «що чекає», список і позначка головної. Чисті функції.
import { plural } from '../walks/format';
import { addDays } from '../walks/time';
import { clockOf, daysBetween, nDays, relDay } from './dates';
import { findOccurrence, occurrences, sortKey } from './recurrence';
import type { Dose, Key, Kind, LocalNow, Occurrence, Series } from './types';

export type Status = 'done' | 'due' | 'late' | 'missed' | 'plan';
export type Row = { o: Occurrence; status: Status; caption: string };
export type Agenda = { pinned: Row[]; days: { date: string; rows: Row[] }[] };
export type Chip = { tone: 'plain' | 'late' | 'done'; text: string; key: Key | null };

export const KIND_EMOJI: Record<Kind, string> = { pill: '💊', vaccine: '💉' };

const DAY_MIN = 1440;
/** Десять років назад: досить для забутої вакцини й без перебору століть на кожній головній. */
const PENDING_LOOKBACK_DAYS = 3660;
/** Спершу близькі дні; далекі (до межі дат) лише для рідкісних повторень. */
const NEXT_WINDOWS = [400, 36_890];
const AGENDA_DAYS = 400;
const AGENDA_MAX_DATES = 45;
/** Від цієї години рахуються сповіщення події без часу. */
const ALL_DAY_NOTIFY_TIME = '09:00';

const toMin = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
/** Скільки хвилин тому настав момент; від'ємне, якщо він попереду. */
export const minutesSince = (date: string, time: string, now: LocalNow) => daysBetween(date, now.date) * DAY_MIN + now.min - toMin(time);
const overdue = (o: Occurrence, now: LocalNow) => minutesSince(o.date, o.time ?? '00:00', now);
/** Чи час події вже настав. */
export const isDue = (o: Occurrence, now: LocalNow) => overdue(o, now) >= 0;
const sameKey = (a: Key, b: Key) => a.seriesId === b.seriesId && a.keyDate === b.keyDate && a.keyIdx === b.keyIdx;
const keyOf = ({ seriesId, keyDate, keyIdx }: Key): Key => ({ seriesId, keyDate, keyIdx });

/**
 * Пізнішу подію записали вже після дати o: друга порція була б подвійною.
 * Лише коли на день одна порція: вечірня, позначена заздалегідь, не закриває ранкову.
 */
export function coveredByLater(s: Series, o: Occurrence): boolean {
	if (s.times.length > 1) return false;
	return s.doses.some((d) => {
		if (d.givenDate < o.date) return false;
		const x = findOccurrence(s, { seriesId: s.id, keyDate: d.keyDate, keyIdx: d.keyIdx });
		return !!x && !x.orphan && sortKey(x) > sortKey(o);
	});
}

/** Єдина подія серії, яка чекає: остання, час якої настав, якщо вона не дана. Продовжена серія вже нічого не просить. */
export function pendingOf(s: Series, now: LocalNow): Occurrence | null {
	if (s.continuedAt && clockOf(now) >= s.continuedAt) return null;
	const last = occurrences([s], addDays(now.date, -PENDING_LOOKBACK_DAYS), now.date)
		.filter((o) => !o.orphan && overdue(o, now) >= 0)
		.at(-1);
	if (!last || last.dose || coveredByLater(s, last)) return null;
	// Щоденна подія через добу вже не чекає, навіть остання в курсі.
	if (s.rec?.freq === 'day' && s.rec.n === 1 && overdue(last, now) >= DAY_MIN) return null;
	return last;
}

/** Стан за вже знайденою подією, що чекає, щоб не шукати її для кожного рядка. */
function statusWith(o: Occurrence, pending: Occurrence | null, now: LocalNow): Status {
	if (o.dose) return 'done';
	const over = overdue(o, now);
	if (pending && sameKey(o, pending)) return over >= DAY_MIN ? 'late' : 'due';
	return over >= 0 ? 'missed' : 'plan';
}

export function statusOf(o: Occurrence, s: Series, now: LocalNow): Status {
	return statusWith(o, pendingOf(s, now), now);
}

/** Наступна недана подія строго після o; null, якщо немає. */
export function nextAfter(s: Series, o: Occurrence): Occurrence | null {
	for (const days of NEXT_WINDOWS) {
		const next = occurrences([s], o.date, addDays(o.date, days)).find((x) => !x.dose && sortKey(x) > sortKey(o));
		if (next) return next;
	}
	return null;
}

/** Остання дана порція: за днем, коли дали, потім за часом запису. */
export function lastDose(s: Series): Dose | null {
	const given = (d: Dose) => `${d.givenDate} ${d.givenAt}`;
	return s.doses.reduce<Dose | null>((max, d) => (!max || given(d) > given(max) ? d : max), null);
}

function caption(o: Occurrence, status: Status, now: LocalNow): string {
	let text: string;
	if (status === 'done') text = `дано, ${o.dose!.userName}`;
	else if (status === 'late') text = `прострочено ${nDays(daysBetween(o.date, now.date))}`;
	else if (status === 'missed') text = 'не дано';
	else if (status === 'due') text = o.date < now.date ? 'вчора, час дати' : 'час дати';
	else text = o.time ? '' : relDay(o.date, now.date);
	const booked = o.booked && (status === 'due' || status === 'plan') ? 'записані до лікаря' : '';
	return [o.time, text, booked].filter(Boolean).join(', ');
}

/** month: 'YYYY-MM' → від першого числа; null → від сьогодні. До 45 днів із подіями, до 400 днів уперед. */
export function agenda(list: Series[], now: LocalNow, month: string | null): Agenda {
	const waiting = new Map(list.map((s) => [s.id, pendingOf(s, now)]));
	const row = (o: Occurrence): Row => {
		const status = statusWith(o, waiting.get(o.seriesId)!, now);
		return { o, status, caption: caption(o, status, now) };
	};
	const pinned = [...waiting.values()]
		.filter((o): o is Occurrence => !!o && o.date < now.date)
		.sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
		.map(row);

	const from = month ? `${month}-01` : now.date;
	const byDate = Map.groupBy(occurrences(list, from, addDays(from, AGENDA_DAYS)), (o) => o.date);
	const days = [...byDate].slice(0, AGENDA_MAX_DATES).map(([date, items]) => ({ date, rows: items.map(row) }));
	return { pinned, days };
}

/** Найближча майбутня вакцина серії без візиту, для якої вже настало найраніше сповіщення. */
function vaccinesToBook(s: Series, now: LocalNow): Occurrence[] {
	if (s.kind !== 'vaccine' || !s.notify.length) return [];
	const lead = Math.max(...s.notify);
	return occurrences([s], now.date, addDays(now.date, Math.ceil(lead / DAY_MIN) + 1))
		.filter((o) => !o.dose && !o.booked && overdue(o, now) < 0 && minutesSince(o.date, o.time ?? ALL_DAY_NOTIFY_TIME, now) >= -lead)
		.slice(0, 1);
}

export function homeChip(list: Series[], now: LocalNow): Chip | null {
	const pending = list.flatMap((s) => pendingOf(s, now) ?? []);
	const items = [...pending, ...list.flatMap((s) => vaccinesToBook(s, now))];
	const late = pending.some((o) => overdue(o, now) >= DAY_MIN);
	const tone = late ? 'late' : 'plain';

	if (items.length > 1) return { tone, text: `${KIND_EMOJI.pill} ${plural(items.length, 'справа', 'справи', 'справ')}`, key: null };
	if (items.length) {
		const [o] = items;
		const clock = o.time && pending.length ? `${o.date < now.date ? 'вчора ' : ''}о ${o.time}` : null;
		const when = late ? 'прострочено' : (clock ?? relDay(o.date, now.date));
		return { tone, text: `${KIND_EMOJI[o.kind]} ${o.title}: ${when}`, key: keyOf(o) };
	}

	const given = list
		.flatMap((s) => s.doses.map((dose) => ({ s, dose })))
		.filter(({ dose }) => dose.givenDate === now.date)
		.sort((a, b) => b.dose.givenAt.localeCompare(a.dose.givenAt))[0];
	if (!given) return null;
	const { s, dose } = given;
	return { tone: 'done', text: `${KIND_EMOJI[s.kind]} дано, ${dose.userName}`, key: { seriesId: s.id, keyDate: dose.keyDate, keyIdx: dose.keyIdx } };
}
