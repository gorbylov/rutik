// Ключі записів і винятків після зміни серії та запобіжник від зайвої дози. Чисті функції.
import { addDays } from '../walks/time';
import { findOccurrence, seriesDates } from './recurrence';
import { isDue, pendingOf } from './status';
import type { Dose, LocalNow, Occurrence, Override, Rec, Series } from './types';

/** Подія в межах однієї серії: день за правилом і номер години. */
export type Slot = { keyDate: string; keyIdx: number };

export const sameSlot = (a: Slot, b: Slot) => a.keyDate === b.keyDate && a.keyIdx === b.keyIdx;
export const earliest = (...days: string[]) => days.reduce((a, b) => (b < a ? b : a));
export const latest = (...days: string[]) => days.reduce((a, b) => (b > a ? b : a));
/** Скільки порцій на день: без годин одна. */
export const portions = (times: string[]) => Math.max(1, times.length);
export const find = (s: Series, { keyDate, keyIdx }: Slot): Occurrence | null => findOccurrence(s, { seriesId: s.id, keyDate, keyIdx });

const ALL = [0, 1, 2, 3];
/** Спершу близькі дні; далекі лише для рідкісних повторень. */
export const WINDOWS = [400, 36_890];

/** Перші n днів правила, не раніші за from, які підходять. */
export function daysFrom(rule: { start: string; rec: Rec | null }, from: string, n = 1, fits: (day: string) => boolean = () => true): string[] {
	let days: string[] = [];
	for (const window of WINDOWS) {
		days = seriesDates(rule, addDays(from, window)).filter((d) => d >= from && fits(d)).slice(0, n);
		if (days.length === n) break;
	}
	return days;
}

/** Нові номери годин: запис лишається при своїй годині. Перестановка 0…3, тож ключі не збігаються. */
export function hourMap(doses: Dose[], before: string[], after: string[]): number[] {
	const slots = (times: string[]): (string | null)[] => (times.length ? times : [null]);
	const old = slots(before);
	const next = slots(after);
	const map = ALL.map((i) => (i < old.length ? next.indexOf(old[i]) : -1));
	// Прибрані години по черзі стають доданими (годину перенесли).
	const added = next.flatMap((t, j) => (old.includes(t) ? [] : [j]));
	for (const i of old.keys()) if (map[i] < 0 && added.length) map[i] = added.shift()!;
	// Решта — записи «за попереднім графіком»: їм спершу номери, яких новий графік не має.
	const used = (i: number) => doses.some((d) => d.keyIdx === i);
	const free = ALL.filter((j) => !map.includes(j)).sort((a, b) => Number(a < next.length) - Number(b < next.length) || a - b);
	const rest = ALL.filter((i) => map[i] < 0).sort((a, b) => Number(used(b)) - Number(used(a)) || a - b);
	for (const i of rest) map[i] = free.shift()!;
	return map;
}

/**
 * Записи з новими ключами; первинний ключ вимагає, щоб вони не збіглися. Перенесені (moved) займають своє місце
 * першими, а запис, чий ключ зайнято, стає поруч як «за попереднім графіком». Жоден не губиться.
 */
export function placeDoses(doses: Dose[], live: number, target: (d: Dose) => Slot & { moved: boolean }): Dose[] {
	const placed = new Map<Dose, Slot>();
	// Набір, а не перебір: записів бувають десятки тисяч.
	const taken = new Set<string>();
	const free = ({ keyDate, keyIdx }: Slot) => !taken.has(`${keyDate}|${keyIdx}`);
	const wanted = doses.map((d) => ({ d, to: target(d) })).sort((a, b) => Number(b.to.moved) - Number(a.to.moved));
	for (const { d, to } of wanted) {
		let { keyDate, keyIdx } = to;
		while (!free({ keyDate, keyIdx })) {
			const spare = [...ALL.slice(live), ...ALL.slice(0, live)].find((i) => free({ keyDate, keyIdx: i }));
			if (spare === undefined) keyDate = addDays(keyDate, 1);
			else keyIdx = spare;
		}
		placed.set(d, { keyDate, keyIdx });
		taken.add(`${keyDate}|${keyIdx}`);
	}
	return doses.map((d) => ({ ...d, ...placed.get(d)! }));
}

/** Замінює виняток із тим самим ключем. Ключ — завжди slot, навіть якщо change скопійовано з іншого винятку. */
export function withOverride(s: Series, slot: Slot, change: Omit<Override, 'keyDate' | 'keyIdx'>): Series {
	return { ...s, overrides: [...s.overrides.filter((x) => !sameSlot(x, slot)), { ...change, keyDate: slot.keyDate, keyIdx: slot.keyIdx }] };
}

export const cancel = (s: Series, slot: Slot): Series =>
	withOverride(s, slot, { cancelled: true, date: slot.keyDate, time: s.times[slot.keyIdx] ?? null, title: '', booked: false });

/** Недані події, перенесені з минулого дня на сьогодні чи пізніше: сховати їх не можна. */
export const movedAhead = (s: Series, now: LocalNow) =>
	s.overrides.filter((x) => !x.cancelled && x.keyDate < now.date && x.date >= now.date && find(s, x)?.dose === null);

/**
 * Запобіжник: зміна графіка сама не просить дози. Чекати може лише дозволена подія; будь-яка інша, що почала б
 * чекати, гаситься разом із давнішими. Пізніші порції того самого дня лишаються.
 */
export function settle(s: Series, allowed: Slot[], now: LocalNow): Series {
	for (let out = s; ; ) {
		const woken = pendingOf(out, now);
		if (!woken || allowed.some((x) => sameSlot(x, woken))) return out;
		const safe = [...allowed, ...movedAhead(out, now)].map((x) => x.keyDate);
		const from = earliest(woken.keyDate, ...safe);
		const activeFrom = out.activeFrom ? latest(out.activeFrom, from) : from;
		out = cancel({ ...out, activeFrom }, woken);
	}
}

/**
 * Те саме, але подія, що чекала (was), має лишитися: якщо новий графік відсунув її вперед або загубив серед інших,
 * вона чекає далі зі своєю датою під новим ключем. Сьогоднішня порція, перенесена на пізніше сьогодні, на місці й так.
 */
export function settleKeeping(s: Series, allowed: Slot[], was: Occurrence, slot: Slot, now: LocalNow): Series {
	const out = settle(s, [...allowed, slot], now);
	const kept = find(out, slot);
	const today = was.date === now.date || (s.rec?.freq === 'day' && s.rec.n === 1);
	if (pendingOf(out, now) || (today && kept && !kept.dose && kept.date <= now.date && !isDue(kept, now))) return out;
	const { date, time, booked } = was;
	const title = s.overrides.find((x) => sameSlot(x, slot))?.title ?? '';
	const pinned = settle(withOverride(s, slot, { cancelled: false, date, time, title, booked }), [...allowed, slot], now);
	return pendingOf(pinned, now) ? pinned : out;
}
