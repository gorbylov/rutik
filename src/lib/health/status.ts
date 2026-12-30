// Стани подій, «що чекає», список і позначка головної. Чисті функції.
import { plural } from '../walks/format';
import { addDays } from '../walks/time';
import { chainOf } from './chain';
import { clockOf, daysBetween, nDays, relDay } from './dates';
import { daysFrom, findOccurrence, occurrences, sortKey, WINDOWS } from './recurrence';
import type { Dose, Key, Kind, LocalNow, Occurrence, Series } from './types';

export type Status = 'done' | 'due' | 'late' | 'missed' | 'plan';
export type Row = { o: Occurrence; status: Status; caption: string };
export type Agenda = { pinned: Row[]; days: { date: string; rows: Row[] }[] };
export type Chip = { tone: 'plain' | 'late' | 'done'; text: string; key: Key | null };

export const KIND_EMOJI: Record<Kind, string> = { pill: '💊', vaccine: '💉' };

const DAY_MIN = 1440;
/** Десять років назад: досить для забутої вакцини й без перебору століть на кожній головній. */
const PENDING_LOOKBACK_DAYS = 3660;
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

// ——— Низка: половини після поділу просять, як одна серія ———

/** Момент події 'YYYY-MM-DDTHH:MM'; без години — початок дня. */
export const momentOf = (o: Occurrence) => `${o.date}T${o.time ?? '00:00'}`;
const onePerDay = (s: Series) => s.times.length <= 1;

/** День, від якого графік ведуть серії after: перший видимий день за правилом, а не дата перенесеної події. */
export function takeoverDay(after: Series[]): string | null {
	const days = after.flatMap((s) => daysFrom(s, s.activeFrom && s.activeFrom > s.start ? s.activeFrom : s.start));
	return days.length ? days.reduce((a, b) => (b < a ? b : a)) : null;
}

/** Чи веде день події вже наступна серія. Подію з винятком людина поставила сама, тож вона лишається. */
function replacedBy(after: Series[], s: Series): (o: Occurrence) => boolean {
	const day = after.length ? takeoverDay(after) : null;
	if (!day) return () => false;
	return (o) => !o.dose && o.keyDate >= day && !s.overrides.some((x) => x.keyDate === o.keyDate && x.keyIdx === o.keyIdx);
}
const replaced = (s: Series) => replacedBy(s.links?.after ?? [], s);

/**
 * Пізнішу подію записали вже після дати o, або того самого дня дали іншу: друга порція була б подвійною.
 * У межах однієї серії пізнішу годину того самого дня людина поставила сама, тож її доза раніше не закриває.
 * Лише коли на день одна порція: вечірня, позначена заздалегідь, не закриває ранкову.
 */
function covered(chain: Series[], s: Series, o: Occurrence): boolean {
	if (!onePerDay(s)) return false;
	const sameDay = (y: Series, x: Occurrence) =>
		y.id === s.id ? sortKey(x) > sortKey(o) || (o.time === null && !sameKey(x, o)) : onePerDay(y);
	return chain.some((y) =>
		y.doses.some((d) => {
			if (d.givenDate < o.date) return false;
			const x = findOccurrence(y, { seriesId: y.id, keyDate: d.keyDate, keyIdx: d.keyIdx });
			return !!x && !x.orphan && (x.date > o.date || (x.date === o.date && sameDay(y, x)));
		})
	);
}

/** Чи закрита подія дозою з будь-якої серії низки. */
export const coveredInChain = (s: Series, o: Occurrence) => covered(chainOf(s), s, o);

/**
 * Єдина подія низки, яка чекає: остання, час якої настав, якщо вона не дана. Якщо наступну серію видалили,
 * від моменту передачі не чекає вже нічого.
 */
export function waitingOf(chain: Series[], now: LocalNow): { series: Series; o: Occurrence } | null {
	const closedAt = chain.at(-1)?.continuedAt;
	if (closedAt && clockOf(now) >= closedAt) return null;
	let last: { series: Series; o: Occurrence } | null = null;
	for (const [i, series] of chain.entries()) {
		const gone = replacedBy(chain.slice(i + 1), series);
		const o = occurrences([series], addDays(now.date, -PENDING_LOOKBACK_DAYS), now.date).findLast((x) => !x.orphan && isDue(x, now) && !gone(x));
		if (o && (!last || sortKey(o) >= sortKey(last.o))) last = { series, o };
	}
	if (!last || last.o.dose || covered(chain, last.series, last.o)) return null;
	// Щоденна подія через добу вже не чекає, навіть остання в курсі.
	const { rec } = last.series;
	return rec?.freq === 'day' && rec.n === 1 && overdue(last.o, now) >= DAY_MIN ? null : last;
}

/** Подія, що чекає, якщо вона належить саме цій серії. */
export function pendingOf(s: Series, now: LocalNow): Occurrence | null {
	const waiting = waitingOf(chainOf(s), now);
	return waiting?.series === s ? waiting.o : null;
}

/** Чи нагадає про майбутню подію хтось інший: її день веде наступна серія або за неї вже дали. */
export function settledElsewhere(s: Series): (o: Occurrence) => boolean {
	const chain = chainOf(s);
	const closedAt = chain.at(-1)!.continuedAt;
	const gone = replaced(s);
	const after = onePerDay(s) ? (s.links?.after ?? []).filter(onePerDay) : [];
	/** Перенесену людиною на день наступної серії попросить уже та. */
	const doubled = (o: Occurrence) => after.some((t) => [o.date, ...t.overrides.filter((x) => x.date === o.date).map((x) => x.keyDate)].some((keyDate) => {
		const x = findOccurrence(t, { seriesId: t.id, keyDate, keyIdx: 0 });
		return x?.date === o.date && !x.orphan;
	}));
	return (o) => (!!closedAt && momentOf(o) >= closedAt) || gone(o) || doubled(o) || covered(chain, s, o);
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

/** Наступна недана подія низки строго після o; null, якщо немає. */
export function nextAfter(s: Series, o: Occurrence): Occurrence | null {
	const chain = chainOf(s);
	const gone = new Map(chain.map((x, i) => [x.id, replacedBy(chain.slice(i + 1), x)]));
	for (const days of WINDOWS) {
		const next = occurrences(chain, o.date, addDays(o.date, days)).find((x) => !x.dose && sortKey(x) > sortKey(o) && !gone.get(x.seriesId)!(x));
		if (next) return next;
	}
	return null;
}

/** Остання дана порція низки: за днем, коли дали, потім за часом запису. */
export function lastDose(s: Series): Dose | null {
	const given = (d: Dose) => `${d.givenDate} ${d.givenAt}`;
	return chainOf(s).flatMap((x) => x.doses).reduce<Dose | null>((max, d) => (!max || given(d) > given(max) ? d : max), null);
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
	const gone = new Map(list.map((s) => [s.id, replaced(s)]));
	const shown = occurrences(list, from, addDays(from, AGENDA_DAYS)).filter((o) => !gone.get(o.seriesId)!(o));
	const byDate = Map.groupBy(shown, (o) => o.date);
	const days = [...byDate].slice(0, AGENDA_MAX_DATES).map(([date, items]) => ({ date, rows: items.map(row) }));
	return { pinned, days };
}

/** Найближча майбутня вакцина низки без візиту, для якої вже настало найраніше сповіщення. */
function vaccineToBook(chain: Series[], now: LocalNow): Occurrence[] {
	const near = chain.flatMap((s) => {
		if (s.kind !== 'vaccine' || !s.notify.length) return [];
		const lead = Math.max(...s.notify);
		const elsewhere = settledElsewhere(s);
		return occurrences([s], now.date, addDays(now.date, Math.ceil(lead / DAY_MIN) + 1)).filter(
			(o) => !o.dose && !o.booked && !isDue(o, now) && minutesSince(o.date, o.time ?? ALL_DAY_NOTIFY_TIME, now) >= -lead && !elsewhere(o)
		);
	});
	return near.sort((a, b) => sortKey(a).localeCompare(sortKey(b))).slice(0, 1);
}

export function homeChip(list: Series[], now: LocalNow): Chip | null {
	const pending = list.flatMap((s) => pendingOf(s, now) ?? []);
	const byId = new Map(list.map((s) => [s.id, s]));
	const chains = list.filter((s) => !s.links?.before.length).map((s) => chainOf(s).map((x) => byId.get(x.id) ?? x));
	const items = [...pending, ...chains.flatMap((chain) => vaccineToBook(chain, now))];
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
