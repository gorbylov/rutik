// Зміна й видалення серії: «лише ця», «ця й наступні», «усі». Чисті функції, вхідну серію не змінюють.
import { weekdayOf } from '../walks/schedule';
import { addDays } from '../walks/time';
import { addMonths, daysBetween } from './dates';
import { monthModes, seriesDates } from './recurrence';
import { nextAfter, pendingOf } from './status';
import type { Dose, LocalNow, Occurrence, Override, Rec, Series, SeriesInput } from './types';

export type Scope = 'this' | 'next' | 'all';
/** Нові версії тієї самої серії, нові серії без id і чи видалити наявну. */
export type Change = { update: Series | null; insert: Omit<Series, 'id'>[]; remove: boolean };

const keep = (update: Series): Change => ({ update, insert: [], remove: false });
const earlier = (a: string, b: string) => (a < b ? a : b);
const pad = (n: number) => String(n).padStart(2, '0');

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

/** Правило після перенесення дати: єдиний день тижня (якщо це день старої дати) йде за датою, неможливий режим місяця стає date. */
export function movedRec(rec: Rec | null, from: string, to: string): Rec | null {
	if (!rec || from === to) return rec;
	if (rec.freq === 'week' && rec.weekdays.length === 1 && rec.weekdays[0] === weekdayOf(from)) return { ...rec, weekdays: [weekdayOf(to)] };
	if (rec.freq === 'month' && !monthModes(to).includes(rec.mode)) return { ...rec, mode: 'date' };
	return rec;
}

/** Людина змінила дату, але не саме правило. */
export function ruleKept(s: Series, o: Occurrence, f: SeriesInput): boolean {
	return sameRule(movedRec(s.rec, o.date, f.start), f.rec);
}

/**
 * Година цієї події у формі. Форма відкривається з s.times, де власну годину замінено на o.time;
 * other — чи змінено, крім неї, ще якісь години.
 */
function ownTime(s: Series, o: Occurrence, times: string[]): { time: string | null; other: boolean } {
	const others = s.times.filter((_, i) => i !== o.keyIdx);
	const added = times.filter((t) => !others.includes(t));
	return { time: added[0] ?? null, other: added.length > 1 || !others.every((t) => times.includes(t)) };
}

/** Чи можна зберегти лише цю подію: виняток тримає тільки дату, годину й назву. */
export function thisAllowed(s: Series, o: Occurrence, f: SeriesInput): boolean {
	const same = s.kind === f.kind && s.note === f.note && s.notify.join() === f.notify.join();
	return same && ruleKept(s, o, f) && !ownTime(s, o, f.times).other;
}

/** Нові номери годин у записах, щоб кожен лишився при своїй годині: одна перестановка 0…3. */
function remap(doses: Dose[], before: string[], after: string[]): Dose[] {
	const slots = (times: string[]): (string | null)[] => (times.length ? times : [null]);
	const old = slots(before);
	const next = slots(after);
	const to = [0, 1, 2, 3].map((i) => (i < old.length && next.includes(old[i]) ? next.indexOf(old[i]) : -1));
	// Прибрані години по черзі стають доданими (годину перенесли).
	const added = next.flatMap((t, j) => (old.includes(t) ? [] : [j]));
	old.map((_, i) => i).filter((i) => to[i] < 0).slice(0, added.length).forEach((i, k) => (to[i] = added[k]));
	// Решта займає вільні номери по порядку й стає записами «за попереднім графіком».
	const free = [0, 1, 2, 3].filter((j) => !to.includes(j));
	const full = to.map((j) => (j < 0 ? free.shift()! : j));
	return doses.map((d) => ({ ...d, keyIdx: full[d.keyIdx] }));
}

/** Замінює виняток із тим самим ключем. */
function withOverride(s: Series, o: Occurrence, change: Omit<Override, 'keyDate' | 'keyIdx'>): Change {
	const others = s.overrides.filter((x) => x.keyDate !== o.keyDate || x.keyIdx !== o.keyIdx);
	return keep({ ...s, overrides: [...others, { keyDate: o.keyDate, keyIdx: o.keyIdx, ...change }] });
}

const daysBefore = (s: Series, cut: string) => seriesDates(s, addDays(cut, -1)).length;

/** Серія, що закінчується напередодні cut; null, якщо в ній не лишилося ні днів, ні записів до дня from. */
function endBefore(s: Series, cut: string, from: string, doses: Dose[]): Series | null {
	const before = daysBefore(s, cut);
	if (!before && !doses.some((d) => d.keyDate < from)) return null;
	const rec = s.rec!;
	// Серію, що вже скінчилася раніше, не подовжуємо.
	const ended = (rec.end.type === 'count' && before >= rec.end.count) || (rec.end.type === 'until' && rec.end.date < cut);
	return {
		...s,
		rec: ended ? rec : { ...rec, end: { type: 'until', date: addDays(cut, -1) } },
		overrides: s.overrides.filter((x) => x.keyDate < cut),
		doses
	};
}

/**
 * Поділ не будить давнішу пропущену подію: якщо в старій серії почала б чекати інша, ніж до поділу,
 * недані події до cut ховаються.
 */
function withoutWaking(s: Series, old: Series, cut: string, now: LocalNow): Series {
	const woken = pendingOf(old, now);
	if (!woken) return old;
	const was = pendingOf(s, now);
	return was && was.keyDate === woken.keyDate && was.keyIdx === woken.keyIdx ? old : { ...old, activeFrom: cut };
}

/** Правило для нової серії з дня cut: «після N разів» отримує лише решту. */
function remaining(rec: Rec, s: Series, cut: string): Rec {
	if (rec.end.type !== 'count') return rec;
	return { ...rec, end: { type: 'count', count: Math.max(1, rec.end.count - daysBefore(s, cut)) } };
}

/** Стара серія закінчується напередодні cut; записи з дня from переходять у нову. */
function split(s: Series, from: string, cut: string, next: SeriesInput, createdAt: string): Change {
	const update = endBefore(s, cut, from, s.doses.filter((d) => d.keyDate < from));
	const doses = remap(s.doses.filter((d) => d.keyDate >= from), s.times, next.times);
	return { update, insert: [{ ...next, activeFrom: null, createdAt, overrides: [], doses }], remove: !update };
}

function editAll(s: Series, o: Occurrence, f: SeriesInput, now: LocalNow): Change {
	const shift = daysBetween(o.date, f.start);
	const moved = movedRec(s.rec, o.date, f.start);
	const withoutEnd = (r: Rec | null): Rec | null => r && { ...r, end: { type: 'never' } };
	const restep = !sameRule(withoutEnd(moved), withoutEnd(f.rec));
	const changed = shift !== 0 || !sameRule(moved, f.rec) || s.times.join() !== f.times.join();

	// Нічого в графіку не змінилося: винятки лишаються, а нова назва доходить і до них.
	if (!changed) {
		const overrides = s.overrides.map((x) => (x.title === s.title ? { ...x, title: '' } : x));
		return keep({ ...s, ...f, start: s.start, overrides });
	}

	const pending = pendingOf(s, now);
	// Подія, що чекає, не має зникнути: відлік не пізніше за неї.
	const anchor = pending ? earlier(f.start, addDays(pending.date, shift)) : f.start;
	let start = anchor;
	if (!f.rec) {
		// Єдина подія стає саме на вибрану дату.
		if (!restep) start = f.start;
	} else if (!restep) {
		start = addDays(s.start, shift);
		// Місяці різної довжини: зсув на дні може зламати «N-й день тижня» або число. Тоді відлік, як для нового кроку.
		if (shift && (f.rec.freq === 'month' || f.rec.freq === 'year')) {
			const target = addDays(o.keyDate, shift);
			const fits =
				(f.rec.freq !== 'month' || monthModes(start).includes(f.rec.mode)) &&
				seriesDates({ start, rec: withoutEnd(f.rec) }, target).at(-1) === target;
			if (!fits) start = anchor;
		}
	}
	// Минулі події за новим графіком заднім числом не з'являються; єдиній події ховати нічого.
	const activeFrom = f.rec ? earlier(now.date, pending ? addDays(pending.date, Math.min(0, shift)) : now.date) : null;
	return keep({ ...s, ...f, start, activeFrom, overrides: [], doses: remap(s.doses, s.times, f.times) });
}

/** f.start — нова дата саме відкритої події o, а не початок серії. */
export function editSeries(s: Series, o: Occurrence, f: SeriesInput, scope: Scope, now: LocalNow): Change {
	if (!s.rec || scope === 'all') return editAll(s, o, f, now);
	if (scope === 'this') {
		if (!thisAllowed(s, o, f)) throw new Error('Цю зміну не можна зберегти лише для однієї події.');
		return withOverride(s, o, { cancelled: false, date: f.start, time: ownTime(s, o, f.times).time, title: f.title, booked: o.booked });
	}
	const rec = f.rec && ruleKept(s, o, f) ? remaining(f.rec, s, o.keyDate) : f.rec;
	const createdAt = `${now.date}T${pad(Math.floor(now.min / 60))}:${pad(now.min % 60)}`;
	// Дату перенесли назад: стара серія закінчується перед нею, щоб дні не подвоїлися.
	const cut = earlier(o.keyDate, f.start);
	const change = split(s, o.keyDate, cut, { ...f, rec }, createdAt);
	return { ...change, update: change.update && withoutWaking(s, change.update, cut, now) };
}

export function deleteFrom(s: Series, o: Occurrence, scope: Scope, now: LocalNow): Change {
	const removed: Change = { update: null, insert: [], remove: true };
	if (!s.rec || scope === 'all') return removed;
	if (scope === 'this') return withOverride(s, o, { cancelled: true, date: o.date, time: o.time, title: '', booked: false });
	// З першого дня серія видаляється цілком; інакше всі записи лишаються в ній.
	const update = endBefore(s, o.keyDate, o.keyDate, s.doses);
	return update ? keep(withoutWaking(s, update, o.keyDate, now)) : removed;
}

export function bookVisit(s: Series, o: Occurrence, date: string, time: string | null): Change {
	// Порожня назва у винятку — «як у серії», щоб перейменування дійшло й до візиту.
	return withOverride(s, o, { cancelled: false, date, time, title: o.title === s.title ? '' : o.title, booked: true });
}

/** Наступна подія й нова дата для неї, якщо цю дали не в той день. */
function shiftPlan(s: Series, o: Occurrence, givenDate: string) {
	const { rec } = s;
	if (!rec || s.times.length || givenDate === o.date) return null;
	const counted = (rec.freq === 'day' && rec.n > 1) || (rec.freq === 'month' && rec.mode === 'date') || rec.freq === 'year';
	if (!counted) return null;
	const next = nextAfter(s, o);
	if (!next || next.keyDate <= o.keyDate) return null;
	const shifted = rec.freq === 'day' ? addDays(givenDate, rec.n) : addMonths(givenDate, rec.n * (rec.freq === 'year' ? 12 : 1));
	if (shifted === next.date || (rec.end.type === 'until' && shifted > rec.end.date)) return null;
	return { rec, next, shifted };
}

/** Чи питати про наступну дату; null, якщо питати нема про що. */
export function shiftOffer(s: Series, o: Occurrence, givenDate: string): { planned: string; shifted: string } | null {
	const plan = shiftPlan(s, o, givenDate);
	return plan && { planned: plan.next.date, shifted: plan.shifted };
}

/** Ділить серію так, що подія після o стає shifted. */
export function shiftNext(s: Series, o: Occurrence, givenDate: string): Change | null {
	const plan = shiftPlan(s, o, givenDate);
	if (!plan) return null;
	const { kind, title, note, times, notify } = s;
	const cut = plan.next.keyDate;
	return split(s, cut, cut, { kind, title, note, times, notify, start: plan.shifted, rec: remaining(plan.rec, s, cut) }, s.createdAt);
}
