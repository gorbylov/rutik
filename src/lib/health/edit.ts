// Зміна й видалення серії: «лише ця», «ця й наступні», «усі». Чисті функції, вхідну серію не змінюють.
//
// Намір людини — різниця між формою й тим, з чим вона відкрилася (openedForm). З нього:
// 1) layout — нові дні серії й куди переходить кожен старий день;
// 2) rebuild — та сама серія на нових днях: записи, винятки, межа activeFrom;
// 3) settle (rekey.ts) — зайвої дози зміна не просить, прострочена подія не зникає.
// «Ця й наступні» — поділ, який нічого не змінює, і rebuild другої половини.
import { weekdayOf } from '../walks/schedule';
import { addDays } from '../walks/time';
import { addMonths, clockOf, daysBetween } from './dates';
import { countUpTo, dayOfMonth, monthLength, monthModes, occurrences, seriesDates, stepDay } from './recurrence';
import { cancel, daysFrom, earliest, find, hourMap, latest, movedAhead, placeDoses, portions, sameSlot, settle, settleKeeping, type Slot, WINDOWS, withOverride } from './rekey';
import { isDue, nextAfter, pendingOf } from './status';
import type { End, LocalNow, Occurrence, Override, Rec, Series, SeriesInput } from './types';

export type Scope = 'this' | 'next' | 'all';
/** Нові версії тієї самої серії, нові серії без id і чи видалити наявну. */
export type Change = { update: Series | null; insert: Omit<Series, 'id'>[]; remove: boolean };

const keep = (update: Series): Change => ({ update, insert: [], remove: false });
const pad = (n: number) => String(n).padStart(2, '0');
const endless = (rec: Rec | null): Rec | null => rec && { ...rec, end: { type: 'never' } };
const sorted = (times: string[]) => [...new Set(times)].sort();

/** Порівнює лише те, що діє: weekdays для week, mode для month, end завжди. */
export function sameRule(a: Rec | null, b: Rec | null): boolean {
	const core = (r: Rec | null) =>
		r &&
		JSON.stringify([
			r.freq,
			r.n,
			r.freq === 'week' ? r.weekdays : null,
			r.freq === 'month' ? r.mode : null,
			r.end.type,
			r.end.type === 'until' ? r.end.date : r.end.type === 'count' ? r.end.count : null
		]);
	return core(a) === core(b);
}

/** Правило після перенесення дати: день тижня старої дати замінюється новим, неможливий режим місяця стає date. */
export function movedRec(rec: Rec | null, from: string, to: string): Rec | null {
	if (!rec || from === to) return rec;
	if (rec.freq === 'week') {
		const weekdays = rec.weekdays.map((w) => (w === weekdayOf(from) ? weekdayOf(to) : w));
		return { ...rec, weekdays: [...new Set(weekdays)].sort((a, b) => a - b) };
	}
	if (rec.freq === 'month' && !monthModes(to).includes(rec.mode)) return { ...rec, mode: 'date' };
	return rec;
}

/** Людина змінила дату, але не саме правило. */
export function ruleKept(s: Series, o: Occurrence, f: SeriesInput): boolean {
	return sameRule(movedRec(s.rec, o.date, f.start), f.rec);
}

// ——— Намір ———

/** Години серії без години самої події. */
const otherTimes = (s: Series, o: Occurrence) => (o.orphan ? s.times : s.times.filter((_, i) => i !== o.keyIdx));

/** Те, з чим відкривається форма: поля серії, але дата й година — самої події. */
export function openedForm(s: Series, o: Occurrence): SeriesInput {
	const { kind, title, note, rec, notify } = s;
	return { kind, title, note, start: o.date, times: sorted([...otherTimes(s, o), ...(o.time ? [o.time] : [])]), rec, notify };
}

type Intent = {
	dateChanged: boolean;
	/** Змінено крок, дні тижня чи режим місяця; закінчення не рахується. */
	stepChanged: boolean;
	endChanged: boolean;
	/** Години серії після зміни. */
	times: string[];
	/** Чи лишилася в події та година, з якою відкрили форму. */
	ownTimeKept: boolean;
};

function intentOf(s: Series, o: Occurrence, f: SeriesInput): Intent {
	const opened = openedForm(s, o).times;
	const others = otherTimes(s, o);
	const same = opened.join() === sorted(f.times).join();
	// Подія без години у формі її не показує: година серії зникла не тому, що її прибрали.
	const ownTimeKept = same || (o.time ? f.times.includes(o.time) : f.times.length <= opened.length);
	let times = f.times;
	if (same) times = s.times;
	else if (ownTimeKept && !o.orphan) {
		const shown = f.times.filter((t) => t !== o.time || others.includes(t));
		const own = s.times[o.keyIdx];
		times = own && shown.length < 4 ? sorted([...shown, own]) : shown;
	}
	const kept = ruleKept(s, o, f);
	const stepChanged = !kept && !sameRule(endless(movedRec(s.rec, o.date, f.start)), endless(f.rec));
	return { dateChanged: f.start !== o.date, stepChanged, endChanged: !kept && !stepChanged, times, ownTimeKept };
}

// ——— Нові дні серії ———

type Layout = {
	start: string;
	rec: Rec | null;
	/** Дні, раніші за цей, серія не показує: вони є в правилі лише заради числа місяця. */
	floor: string | null;
	/** Куди переходить день, на якому стоїть відкрита подія, подія, що чекає, чи (для збереженого кроку) будь-яка інша. */
	dayOf: (day: string) => string | null;
};

/** Правило тримається числа місяця. */
const numbered = (rec: Rec) => rec.freq === 'year' || (rec.freq === 'month' && rec.mode === 'date');

const isDaily = (rec: Rec | null) => rec?.freq === 'day' && rec.n === 1;

/** «Після N разів» на extra разів довше. */
const longer = (rec: Rec, extra: number): Rec => (rec.end.type === 'count' ? { ...rec, end: { type: 'count', count: rec.end.count + extra } } : rec);

/**
 * Початок, від якого day — i-та дата. Короткий місяць губить 31 число, тому за потреби відступаємо далі;
 * extra — скільки зайвих перших дат з’явилося.
 */
function startBefore(day: string, rec: Rec, i: number, number = dayOfMonth(day)): { start: string; extra: number } {
	for (let extra = 0; numbered(rec) && extra <= 48; extra++) {
		const back = stepDay(day, rec, -(i + extra));
		if (monthLength(back) >= number) return { start: `${back.slice(0, 8)}${pad(number)}`, extra };
	}
	return { start: stepDay(day, rec, -i), extra: 0 };
}

/** Дати й крок ті самі; могло змінитися закінчення. */
const sameDays = (s: Series, f: SeriesInput): Layout => ({ start: s.start, rec: f.rec, floor: s.activeFrom, dayOf: (day) => day });

/** Номер дня за правилом (для дня поза правилом — номер попереднього). Дні рахуються один раз, із запасом. */
function dayIndex(rule: { start: string; rec: Rec | null }): (day: string) => number {
	let days: string[] = [];
	let upto = '';
	return (day) => {
		if (day > upto) days = seriesDates(rule, (upto = addDays(day, 3660)));
		return countUpTo(days, day) - 1;
	};
}

/** Крок той самий, дні зсунуто за відкритою подією. */
function shiftedDays(s: Series, o: Occurrence, f: SeriesInput): Layout {
	const { rec } = f;
	if (!rec) return { start: f.start, rec, floor: null, dayOf: () => f.start };

	if (rec.freq === 'week') {
		const monday = (day: string) => addDays(day, -weekdayOf(day));
		const shift = daysBetween(monday(o.date), monday(f.start));
		// Понеділок, перенесений на суботу перед ним, не зсуває середу: через межу тижня перейшов лише один день.
		const alone = rec.n === 1 && weekdayOf(o.date) !== weekdayOf(f.start) && Math.abs(daysBetween(o.date, f.start)) < 7;
		const dayOf = (day: string) => {
			if (weekdayOf(day) === weekdayOf(o.date)) return addDays(monday(day), shift + weekdayOf(f.start));
			return alone ? day : addDays(day, shift);
		};
		// Новий день тижня може випередити решту, тому дивимося на цілий перший тиждень.
		const first = (from: string) => earliest(dayOf(from), ...daysFrom(s, from, s.rec!.weekdays.length).map(dayOf));
		// Якщо серія починалася з відкритої події, зсув не додає нічого раніше за неї.
		const [begin = s.start] = daysFrom(s, s.start);
		const start = begin === o.keyDate ? latest(first(begin), earliest(begin, f.start)) : first(begin);
		return { start, rec, floor: s.activeFrom && first(s.activeFrom), dayOf };
	}

	const index = dayIndex({ start: s.start, rec: endless(s.rec) });
	const { start, extra } = startBefore(f.start, rec, index(o.keyDate));
	const dayOf = (day: string) => stepDay(start, rec, index(day) + extra);
	const [first = s.start] = s.activeFrom ? daysFrom(s, s.activeFrom) : [];
	return { start, rec: longer(rec, extra), floor: s.activeFrom || extra ? dayOf(first) : null, dayOf };
}

/** Крок інший: відлік від події, що чекає, а якщо такої немає — від відкритої. */
function newDays(s: Series, o: Occurrence, f: SeriesInput, was: Occurrence | null, now: LocalNow): Layout {
	const { rec } = f;
	const dateChanged = f.start !== o.date;
	const own = dateChanged ? f.start : o.keyDate;
	let anchor = own;
	if (was && !sameSlot(was, o)) anchor = dateChanged ? earliest(own, addDays(was.keyDate, daysBetween(o.date, f.start))) : was.keyDate;
	// Щоденна подія через добу вже не чекає, тож прострочену наздоганяємо сьогодні.
	if (was && !dateChanged && isDaily(rec)) anchor = latest(anchor, now.date);

	let start = anchor;
	let extra = 0;
	if (rec?.freq === 'month' && rec.mode !== 'date') {
		// «Четверта середа» — та, яку видно у формі, а не день тижня події, від якої йде відлік.
		const pattern = !dateChanged && s.rec?.freq === 'month' && s.rec.mode === rec.mode ? s.start : f.start;
		const months = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
		start = stepDay(pattern, { ...rec, n: 1 }, months(anchor) - months(pattern));
	} else if (rec && numbered(rec)) {
		// Подія на 28 лютого від серії з 31 числа й далі належить 31 числу.
		const short = !dateChanged && s.rec?.freq === rec.freq && dayOfMonth(anchor) === monthLength(anchor);
		({ start, extra } = startBefore(anchor, rec, 0, short ? Math.max(dayOfMonth(anchor), dayOfMonth(s.start)) : undefined));
	}
	const first = extra ? anchor : start;
	const dayOf = (day: string) => (day === was?.keyDate || !was ? first : own);
	return { start, rec: rec && longer(rec, extra), floor: extra ? anchor : null, dayOf };
}

// ——— Серія на нових днях ———

type Plan = Intent & Layout & {
	/** same — дні ті самі, shift — зсунуті, step — відлік заново. */
	days: 'same' | 'shift' | 'step';
	/** Старий номер години → новий; номери від live графік не має. */
	hours: number[];
	live: number;
	/** Чи чекала саме відкрита подія. */
	ownWaited: boolean;
};

function planOf(s: Series, o: Occurrence, f: SeriesInput, was: Occurrence | null, now: LocalNow): Plan {
	const intent = intentOf(s, o, f);
	const days = intent.stepChanged || (intent.dateChanged && o.orphan) ? 'step' : intent.dateChanged ? 'shift' : 'same';
	const layout = days === 'step' ? newDays(s, o, f, was, now) : days === 'shift' ? shiftedDays(s, o, f) : sameDays(s, f);
	const ownWaited = !!was && !o.orphan && sameSlot(was, o);
	return { ...intent, ...layout, days, hours: hourMap(s.doses, s.times, intent.times), live: portions(intent.times), ownWaited };
}

/** Година серії для події; null — без години. */
const hourOf = (times: string[], idx: number) => times[idx] ?? null;
const isGiven = (s: Series, slot: Slot) => s.doses.some((d) => sameSlot(d, slot));

/** Порція в день day; якщо її годину прибрали — перша недана й незайнята того самого дня. */
function slotOn(next: Series, plan: Plan, day: string, keyIdx: number, busy: Slot[] = []): Slot | null {
	const same = { keyDate: day, keyIdx: plan.hours[keyIdx] };
	if (same.keyIdx < plan.live) return same;
	const rest = Array.from({ length: plan.live }, (_, i) => ({ keyDate: day, keyIdx: i }));
	return rest.find((x) => !isGiven(next, x) && !busy.some((y) => sameSlot(x, y))) ?? null;
}

/** Новий день відкритої події. Якщо в новому правилі її дня немає, найближчий бере лише та, що чекала або мала власну дату. */
function ownDayOf(next: Series, s: Series, o: Occurrence, plan: Plan): string | null {
	const wanted = o.orphan ? null : plan.dayOf(o.keyDate);
	if (!wanted || plan.days !== 'step') return wanted;
	const [day = null] = daysFrom(next, wanted);
	const special = plan.dateChanged || o.booked || o.date !== o.keyDate || o.time !== hourOf(s.times, o.keyIdx);
	return day === wanted || plan.ownWaited || (!o.dose && special) ? day : null;
}

/** Запис відкритої події йде за нею, дані наперед — за своїм днем, решта ключа дати не міняє. */
function movedDoses(s: Series, o: Occurrence, f: SeriesInput, plan: Plan, ownDay: string | null, now: LocalNow) {
	const ruled = new Set(seriesDates(s, latest(s.start, ...s.doses.map((d) => d.keyDate))));
	return placeDoses(s.doses, plan.live, (d) => {
		const keyIdx = plan.hours[d.keyIdx];
		if (!o.orphan && sameSlot(d, o)) return { keyDate: ownDay ?? (plan.dateChanged ? f.start : d.keyDate), keyIdx, moved: true };
		const ahead = plan.days === 'shift' && d.keyDate > now.date && ruled.has(d.keyDate) && d.keyIdx < portions(s.times);
		return { keyDate: ahead ? plan.dayOf(d.keyDate)! : d.keyDate, keyIdx, moved: ahead };
	});
}

/** Виняток, що нічого не переносить: лише інша назва. Така подія йде за правилом. */
const isPlain = (s: Series, x: Override) => !x.cancelled && !x.booked && x.date === x.keyDate && x.time === hourOf(s.times, x.keyIdx);

/** Місця інших перенесених (cancelled — і видалених) подій тих самих днів: подія, чию годину прибрали, їх не займає. */
function reservedSlots(s: Series, o: Occurrence, was: Occurrence | null, plan: Plan, cancelled: boolean): Slot[] {
	if (plan.days !== 'same') return [];
	return s.overrides
		.filter((x) => !sameSlot(x, o) && !(was && sameSlot(x, was)) && !isPlain(s, x) && (cancelled || !x.cancelled))
		.map((x) => ({ keyDate: x.keyDate, keyIdx: plan.hours[x.keyIdx] }));
}

/** Нове місце не відкритої події: її день або найближчий вільний, де ще нічого не дано. busy — місця, зайняті іншими. */
function placeOther(next: Series, x: Slot, busy: Slot[], plan: Plan): { slot: Slot | null; rec: Rec | null } {
	const { rec } = next;
	const free = (day: string) => {
		const slot = slotOn(next, plan, day, x.keyIdx, busy);
		return !!slot && !isGiven(next, slot) && !busy.some((y) => sameSlot(slot, y));
	};
	const from = plan.dayOf(x.keyDate)!;
	// Незмінене закінчення не відрізає її: за потреби воно відсувається до нового дня.
	const rule = { start: next.start, rec: plan.days === 'shift' && !plan.endChanged ? endless(rec) : rec };
	const [day] = plan.days === 'same' ? [from].filter(free) : daysFrom(rule, from, 1, free);
	if (!day) return { slot: null, rec };
	const slot = slotOn(next, plan, day, x.keyIdx, busy);
	if (!rec || seriesDates(next, day).includes(day)) return { slot, rec };
	const end: End = rec.end.type === 'count' ? { type: 'count', count: seriesDates(rule, day).length } : { type: 'until', date: day };
	return { slot, rec: { ...rec, end } };
}

/** Нове місце події, що чекала (не відкритої). Якщо того дня лишилася сама відкрита недана порція, чекає вона. */
function placeWaiting(next: Series, was: Occurrence, own: Slot | null, reserved: Slot[], plan: Plan): { slot: Slot | null; rec: Rec | null } {
	const placed = placeOther(next, was, own ? [own, ...reserved] : reserved, plan);
	const takesOver = !placed.slot && own && own.keyDate === plan.dayOf(was.keyDate) && !isGiven(next, own);
	return takesOver ? { ...placed, slot: own } : placed;
}

/** Винятки решти подій лишаються, поки крок правила той самий; новий крок їх скидає. */
function carryOverrides(next: Series, s: Series, o: Occurrence, was: Occurrence | null, places: { own: Slot | null; waited: Slot | null }, plan: Plan, now: LocalNow): Series {
	if (plan.days === 'step') return next;
	const taken = [places.own, places.waited].filter((x) => x !== null);
	const ruled = new Set(seriesDates(s, latest(s.start, ...s.overrides.map((x) => x.keyDate))));
	let out = next;
	// Візити останні: вони самі обходять зайняті місця.
	const queue = [...s.overrides].sort((a, b) => Number(a.booked) - Number(b.booked));
	for (const x of queue) {
		if (sameSlot(x, o) || !ruled.has(x.keyDate)) continue;
		let slot: Slot | null = { keyDate: plan.dayOf(x.keyDate)!, keyIdx: plan.hours[x.keyIdx] };
		if (plan.days === 'shift') {
			const event = find(s, x);
			const busy = [...taken, ...out.overrides];
			if (was && sameSlot(x, was)) slot = places.waited;
			else if (x.cancelled) slot = busy.some((y) => sameSlot(y, slot!)) ? null : slot;
			// Дане лишається при своєму записі, а пропущене зсув не повертає (див. closedDays).
			else if (!event || event.dose || isDue(event, now)) slot = null;
			else if (x.booked) ({ slot, rec: out.rec } = placeOther(out, x, busy, plan));
		}
		const isWas = !!was && sameSlot(x, was);
		if (!slot || slot.keyIdx >= plan.live || (!isWas && taken.some((y) => sameSlot(y, slot!)))) continue;
		// Година, що дорівнювала годині серії, міняється разом із нею.
		const time = x.time === hourOf(s.times, x.keyIdx) ? hourOf(plan.times, slot.keyIdx) : x.time;
		// Візит призначено на певний день; решта йде за своєю подією з тим самим відступом.
		const date = x.booked ? x.date : addDays(slot.keyDate, daysBetween(x.keyDate, x.date));
		out = withOverride(out, slot, { ...x, date, time, title: x.title === s.title ? '' : x.title });
	}
	return out;
}

/** Виняток відкритої події: дата з форми, а власні година, назва й візит лишаються, якщо їх не міняли. */
function keepOwn(next: Series, s: Series, o: Occurrence, f: SeriesInput, plan: Plan, slot: Slot, now: LocalNow): Series {
	const old = s.overrides.find((x) => sameSlot(x, o));
	const hour = hourOf(plan.times, slot.keyIdx);
	// Прострочену подію, що стала щоденною, наздоганяємо сьогодні (див. newDays).
	const catchUp = plan.days === 'step' && plan.ownWaited && !plan.dateChanged && o.date < now.date && isDaily(next.rec);
	const own = {
		cancelled: old?.cancelled ?? false,
		date: catchUp ? slot.keyDate : f.start,
		time: plan.ownTimeKept && o.time !== hourOf(s.times, o.keyIdx) ? o.time : hour,
		title: !old || old.title === s.title ? '' : old.title,
		booked: o.booked
	};
	const plain = !own.cancelled && !own.booked && !own.title && own.date === slot.keyDate && own.time === hour;
	return plain ? next : withOverride(next, slot, own);
}

/** Межа, до якої недані події сховані: за новим графіком заднім числом нічого не з’являється. */
function activeFromOf(next: Series, s: Series, plan: Plan, waiting: Slot[], now: LocalNow): string | null {
	if (plan.days === 'same' && !plan.endChanged && plan.times === s.times) return s.activeFrom;
	if (!next.rec) return null;
	const visible = [...waiting, ...movedAhead(next, now)].map((x) => x.keyDate);
	const from = latest(plan.floor ?? next.start, earliest(now.date, ...visible));
	return from > next.start ? from : null;
}

/** Дні, на які зсув переніс уже дані й пропущені події: просити про них удруге не можна. */
function closedDays(s: Series, was: Occurrence | null, o: Occurrence, plan: Plan, now: LocalNow): Slot[] {
	if (plan.days !== 'shift' || !s.rec) return [];
	return occurrences([s], '2000-01-01', now.date)
		.filter((x) => !x.orphan && x.keyDate <= now.date && (x.dose || isDue(x, now)) && !sameSlot(x, o) && !(was && sameSlot(x, was)))
		.map((x) => ({ from: x.keyDate, keyDate: plan.dayOf(x.keyDate)!, keyIdx: plan.hours[x.keyIdx] }))
		.filter((x) => x.keyDate !== x.from);
}

/** Момент події 'YYYY-MM-DDTHH:MM'; без години — початок дня. */
const momentOf = (o: Occurrence) => `${o.date}T${o.time ?? '00:00'}`;

/**
 * Продовжена серія не заходить у дні наступної: там дозу просить уже та. Лишаються дані порції й події keep
 * (відкрита та та, що чекає).
 */
function endAtHandover(s: Series, keep: Slot[]): Series {
	const day = s.continuedAt?.slice(0, 10);
	if (!day || !s.rec || !daysFrom(s, day).length) return s;
	const days = seriesDates(s, latest(day, ...[...keep, ...s.doses].map((x) => x.keyDate)));
	const stays = (o: Occurrence) => !!o.dose || momentOf(o) < s.continuedAt! || keep.some((x) => sameSlot(x, o));
	const portion = Array.from({ length: portions(s.times) }, (_, i) => i);
	const inside = days.filter((d) => d >= day).flatMap((keyDate) => portion.flatMap((keyIdx) => find(s, { keyDate, keyIdx }) ?? []));
	const last = latest(addDays(day, -1), ...inside.filter(stays).map((o) => o.keyDate));
	let out = s;
	if (daysFrom(s, addDays(last, 1)).length) out = { ...s, rec: { ...s.rec, end: { type: 'until', date: last } } };
	for (const o of inside) if (o.keyDate <= last && !stays(o)) out = cancel(out, o);
	return out;
}

/**
 * Подію, яку людина сама поставила після моменту передачі, продовжена серія має попросити. Момент знімається,
 * лише якщо інших неданих подій (others — та, що чекає) у ній немає: разом із наступною серією вони просили б двічі.
 */
function askAfterHandover(s: Series, own: Slot, others: boolean, now: LocalNow): Series {
	const o = find(s, own);
	if (!s.continuedAt || !o || o.dose || momentOf(o) < s.continuedAt || others) return s;
	const planned = occurrences([s], now.date, s.continuedAt.slice(0, 10)).some((x) => !x.dose && !sameSlot(x, own) && !isDue(x, now) && momentOf(x) < s.continuedAt!);
	return planned ? s : { ...s, continuedAt: null };
}

/**
 * Подія, що чекає, лишилася на своїй даті, а зсув привів туди ж іншу з тією самою порцією: просити можна лише одну.
 * Відкриту людина поставила туди сама, тож лишається вона; візити не чіпаємо.
 */
function onePortion(s: Series, was: Occurrence, waited: Slot, own: Slot | null, now: LocalNow): Series {
	const kept = find(s, waited);
	if (kept?.date !== was.date) return s;
	const later = occurrences([s], now.date, was.date).filter((x) => !x.dose && !x.booked && x.keyIdx === waited.keyIdx && !isDue(x, now) && !sameSlot(x, waited));
	const stays = later.find((x) => own && sameSlot(x, own)) ?? kept;
	return later.length ? [kept, ...later].filter((x) => !x.booked && !sameSlot(x, stays)).reduce((out, x) => cancel(out, x), s) : s;
}

/** Дні, які поділ із перенесенням назад віддав новій серії, хоч їхні записи лишилися в старій. */
type Gap = { given: Slot[]; waiting: Slot | null };

/** Та сама серія після правки; was — її подія, що чекала до зміни. */
function rebuild(s: Series, o: Occurrence, f: SeriesInput, was: Occurrence | null, now: LocalNow, gap: Gap = { given: [], waiting: null }): Series {
	const plan = planOf(s, o, f, was, now);
	const { kind, title, note, notify } = f;
	let next: Series = { ...s, kind, title, note, notify, start: plan.start, rec: plan.rec, times: plan.times, activeFrom: null, overrides: [], doses: [] };

	// Куди перейшли відкрита подія, записи й подія, що чекала.
	const ownDay = ownDayOf(next, s, o, plan);
	next.doses = movedDoses(s, o, f, plan, ownDay, now);
	const own = ownDay ? slotOn(next, plan, ownDay, o.keyIdx, reservedSlots(s, o, was, plan, !plan.ownWaited)) : null;
	let waited = plan.ownWaited ? own : null;
	if (was && !plan.ownWaited) ({ slot: waited, rec: next.rec } = placeWaiting(next, was, own, reservedSlots(s, o, was, plan, false), plan));

	// Винятки й сховане минуле.
	next = carryOverrides(next, s, o, was, { own, waited }, plan, now);
	if (was && waited && !plan.ownWaited && plan.days === 'step' && !isDaily(next.rec)) {
		// Новий крок дає події, що чекає, інший ключ, але не іншу дату.
		const { date, booked } = was;
		const hour = hourOf(next.times, waited.keyIdx);
		const time = was.time === hourOf(s.times, was.keyIdx) ? hour : was.time;
		if (booked || date !== waited.keyDate || time !== hour) next = withOverride(next, waited, { cancelled: false, date, time, title: '', booked });
	}
	if (own) next = keepOwn(next, s, o, f, plan, own, now);
	const ownVisible = own && !o.dose && (plan.dateChanged || o.date >= now.date);
	next.activeFrom = activeFromOf(next, s, plan, [...(waited ? [waited] : []), ...(ownVisible ? [own] : [])], now);
	const given = gap.given.map((x) => ({ ...x, keyIdx: plan.hours[x.keyIdx] }));
	// Набір даних місць: пошук серед записів на кожен закритий день був би квадратичним.
	const dosed = new Set(next.doses.map((d) => `${d.keyDate}|${d.keyIdx}`));
	for (const slot of [...closedDays(s, was, o, plan, now), ...given]) {
		if (dosed.has(`${slot.keyDate}|${slot.keyIdx}`)) continue;
		const busy = [own, waited, ...next.overrides].some((x) => x && sameSlot(x, slot));
		if (!busy && find(next, slot)?.dose === null) next = cancel(next, slot);
	}

	if (plan.days !== 'same' || plan.endChanged || plan.times !== s.times) next = endAtHandover(next, [own, waited].filter((x) => x !== null));
	if (own && (plan.dateChanged || !plan.ownTimeKept)) next = askAfterHandover(next, own, !!waited && !sameSlot(waited, own), now);

	// Чекати може відкрита подія, якщо її перенесли, вона вже чекала або її час ще не минав.
	const allowed: Slot[] = gap.waiting ? [{ keyDate: gap.waiting.keyDate, keyIdx: plan.hours[gap.waiting.keyIdx] }] : [];
	if (own && !o.dose && (plan.dateChanged || plan.ownWaited || !isDue(o, now))) allowed.push(own);
	const movedByHand = plan.ownWaited && (plan.dateChanged || !plan.ownTimeKept);
	if (!was || !waited || movedByHand) return settle(next, allowed, now);
	const settled = settleKeeping(next, allowed, was, waited, now);
	return plan.days === 'shift' && !plan.ownWaited ? onePortion(settled, was, waited, own, now) : settled;
}

// ——— Поділ ———

const daysBefore = (s: Series, cut: string) => seriesDates(s, addDays(cut, -1));

/** Серія, що закінчується напередодні cut, із записами до дня from; null, якщо показувати в ній нема чого. continuedAt — коли її продовжить інша. */
function endBefore(s: Series, cut: string, from: string | null, now: LocalNow, continuedAt = s.continuedAt): Series | null {
	const days = daysBefore(s, cut);
	const doses = from ? s.doses.filter((d) => d.keyDate < from) : s.doses;
	if (!doses.length && !days.some((d) => !s.activeFrom || d >= s.activeFrom)) return null;
	const rec = s.rec!;
	// Серію, що вже скінчилася раніше, не подовжуємо.
	const ended = (rec.end.type === 'count' && days.length >= rec.end.count) || (rec.end.type === 'until' && rec.end.date < cut);
	const was = pendingOf(s, now);
	const old: Series = {
		...s,
		rec: ended ? rec : { ...rec, end: { type: 'until', date: addDays(cut, -1) } },
		overrides: s.overrides.filter((x) => x.keyDate < cut),
		doses,
		continuedAt
	};
	return settle(old, was ? [was] : [], now);
}

/** Момент, коли нова серія next перебирає графік: її перша подія. */
function handoverTo(next: Series, stillWaits: boolean, now: LocalNow): string | null {
	// Подію, що чекає в старій серії, не закривають раніші за неї події нової: лише наступна.
	const takes = (o: Occurrence) => !o.orphan && !(stillWaits && isDue(o, now));
	for (const window of WINDOWS) {
		const first = occurrences([next], '2000-01-01', addDays(now.date, window)).find(takes);
		if (first) return momentOf(first);
	}
	return null;
}

/** cut — день, перед яким закінчується стара серія. */
function editNext(s: Series, o: Occurrence, f: SeriesInput, cut: string, createdAt: string, now: LocalNow): Change {
	const [first] = daysFrom(s, o.keyDate);
	const was = pendingOf(s, now);
	// Від запису «за попереднім графіком», після якого днів уже немає, відділяти нічого.
	if (!first) return keep(rebuild(s, o, f, was, now));

	const { dateChanged, stepChanged, endChanged } = intentOf(s, o, f);
	const rule = s.rec!;
	const before = daysBefore(s, first).length;
	// 31 число, що в лютому стало 28-м: нова серія рахує від того самого початку, а дні до поділу ховає.
	const sameRuleDays = !dateChanged || (!stepChanged && !o.orphan);
	const sameStart = sameRuleDays && numbered(rule) && dayOfMonth(s.start) !== dayOfMonth(first);
	const hidden = latest(first, s.activeFrom ?? first);
	const tail: Series = {
		...s,
		start: sameStart ? s.start : first,
		rec: sameStart ? rule : longer(rule, -before),
		activeFrom: sameStart || hidden > first ? hidden : null,
		overrides: s.overrides.filter((x) => x.keyDate >= o.keyDate),
		doses: s.doses.filter((d) => d.keyDate >= o.keyDate)
	};
	let { rec } = f;
	// «Після N разів»: незмінене N — решта разів, введене людиною рахується від відкритої події.
	if (rec && !stepChanged) rec = endChanged ? longer(rec, sameStart ? before : 0) : { ...rec, end: tail.rec!.end };

	const inGap = (x: Slot) => x.keyDate >= cut && x.keyDate < o.keyDate;
	const gap = { given: s.doses.filter(inGap), waiting: was && inGap(was) ? was : null };
	const tailNext = rebuild(tail, o, { ...f, rec }, was && was.keyDate >= o.keyDate ? was : null, now, gap);
	// Від першої події нової серії стара вже не просить: два прохання про одну таблетку — подвійна доза.
	const stillWaits = !!was && was.keyDate < cut && !pendingOf(tailNext, now);
	const update = endBefore(s, cut, o.keyDate, now, handoverTo(tailNext, stillWaits, now) ?? s.continuedAt);
	const { id: _, ...next } = tailNext;
	return { update, insert: [{ ...next, createdAt }], remove: !update };
}

// ——— Дії ———

/** Година, яку виняток «лише ця» бере з форми; other — чи змінено, крім неї, ще якісь години. */
function ownTime(s: Series, o: Occurrence, f: SeriesInput): { time: string | null; other: boolean } {
	if (openedForm(s, o).times.join() === sorted(f.times).join()) return { time: o.time, other: false };
	const others = otherTimes(s, o);
	const added = f.times.filter((t) => !others.includes(t));
	return { time: added[0] ?? null, other: added.length > 1 || !others.every((t) => f.times.includes(t)) };
}

/** Чи можна зберегти лише цю подію: виняток тримає тільки дату, годину й назву. */
export function thisAllowed(s: Series, o: Occurrence, f: SeriesInput): boolean {
	const same = s.kind === f.kind && s.note === f.note && s.notify.join() === f.notify.join();
	return same && !o.orphan && ruleKept(s, o, f) && !ownTime(s, o, f).other;
}

/** Змінює одну подію; інша через це чекати не починає. */
function editOne(s: Series, o: Occurrence, change: { date: string; time: string | null; title: string; booked: boolean }, now: LocalNow): Change {
	const was = pendingOf(s, now);
	const revives = change.date !== o.date || change.time !== o.time || !isDue(o, now);
	const allowed = [...(was ? [was] : []), ...(revives ? [o] : [])];
	let next = withOverride(s, o, { cancelled: false, ...change });
	if (change.date !== o.date || change.time !== o.time) next = askAfterHandover(next, o, !!was && !sameSlot(was, o), now);
	return keep(settle(next, allowed, now));
}

/** f.start — нова дата саме відкритої події o, а не початок серії. */
export function editSeries(s: Series, o: Occurrence, f: SeriesInput, scope: Scope, now: LocalNow): Change {
	if (!s.rec || scope === 'all') return keep(rebuild(s, o, f, pendingOf(s, now), now));
	if (scope === 'this') {
		if (!thisAllowed(s, o, f)) throw new Error('Цю зміну не можна зберегти лише для однієї події.');
		// Форма показує назву серії: незмінена не стирає власної назви події.
		return editOne(s, o, { date: f.start, time: ownTime(s, o, f).time, title: f.title === s.title ? o.title : f.title, booked: o.booked }, now);
	}
	// Дату перенесли назад: стара серія закінчується перед нею, щоб дні не подвоїлися.
	const cut = f.start === o.date ? o.keyDate : earliest(o.keyDate, f.start);
	return editNext(s, o, f, cut, clockOf(now), now);
}

/** Записи знищує лише видалення всієї серії. */
export function deleteFrom(s: Series, o: Occurrence, scope: Scope, now: LocalNow): Change {
	const removed: Change = { update: null, insert: [], remove: true };
	if (!s.rec || scope === 'all') return removed;
	if (scope === 'this') {
		const was = pendingOf(s, now);
		return keep(settle(cancel(s, o), was && !sameSlot(was, o) ? [was] : [], now));
	}
	const update = endBefore(s, o.keyDate, null, now);
	return update ? keep(update) : removed;
}

export function bookVisit(s: Series, o: Occurrence, date: string, time: string | null, now: LocalNow): Change {
	// Порожня назва у винятку — «як у серії», щоб перейменування дійшло й до візиту.
	return editOne(s, o, { date, time, title: o.title === s.title ? '' : o.title, booked: true }, now);
}

/** Наступна подія й нова дата для неї, якщо цю дали не в той день. */
function shiftPlan(s: Series, o: Occurrence, givenDate: string) {
	const { rec } = s;
	if (!rec || s.times.length || givenDate === o.date) return null;
	const counted = (rec.freq === 'day' && rec.n > 1) || (rec.freq === 'month' && rec.mode === 'date') || rec.freq === 'year';
	if (!counted) return null;
	const next = nextAfter(s, o);
	if (!next || next.keyDate <= o.keyDate) return null;
	// Після o вже дали ще одну: відлік від давнішої поставив би наступну впритул до неї.
	if (s.doses.some((d) => d.keyDate > o.keyDate)) return null;
	const shifted = rec.freq === 'day' ? addDays(givenDate, rec.n) : addMonths(givenDate, rec.n * (rec.freq === 'year' ? 12 : 1));
	if (shifted === next.date || (rec.end.type === 'until' && shifted > rec.end.date)) return null;
	return { next, shifted };
}

/** Чи питати про наступну дату; null, якщо питати нема про що. */
export function shiftOffer(s: Series, o: Occurrence, givenDate: string): { planned: string; shifted: string } | null {
	const plan = shiftPlan(s, o, givenDate);
	return plan && { planned: plan.next.date, shifted: plan.shifted };
}

/** Ділить серію так, що подія після o стає shifted. */
export function shiftNext(s: Series, o: Occurrence, givenDate: string, now: LocalNow): Change | null {
	const plan = shiftPlan(s, o, givenDate);
	if (!plan) return null;
	// Відлік іде від дня, коли дали, тож власний виняток наступної події вже не діє.
	const plain = { ...s, overrides: s.overrides.filter((x) => !sameSlot(x, plan.next)) };
	const next = find(plain, plan.next)!;
	return editNext(plain, next, { ...openedForm(plain, next), start: plan.shifted }, next.keyDate, s.createdAt, now);
}
