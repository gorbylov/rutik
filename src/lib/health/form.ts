// Форма події: заготовки, готові варіанти повторення, найближчі дати. Чисті функції, форму не змінюють.
import { plural } from '../walks/format';
import { weekdayOf } from '../walks/schedule';
import { addDays } from '../walks/time';
import { endless, movedRec, sameRule } from './edit';
import { NOTIFY } from './input';
import { daysFrom, monthModes, ruleText, seriesDates } from './recurrence';
import type { Kind, MonthMode, Rec, SeriesInput } from './types';

export type Preset = 'none' | 'day' | 'week' | 'month-date' | 'month-nth' | 'month-last' | 'year' | 'custom';
type ReadyPreset = Exclude<Preset, 'custom'>;

/** Подія сталася: підпис кнопки. */
export const GIVEN_LABEL: Record<Kind, string> = { pill: 'Таблетку дали', vaccine: 'Вакцину зробили' };

export const MAX_TIMES = 4;
const PREVIEW_DATES = 4;

const plainRec = (freq: Rec['freq'], start: string, mode: MonthMode = 'date'): Rec => ({
	freq,
	n: 1,
	weekdays: freq === 'week' ? [weekdayOf(start)] : [],
	mode,
	end: { type: 'never' }
});

export function blankForm(kind: Kind, today: string): SeriesInput {
	const vaccine = kind === 'vaccine';
	return { kind, title: '', note: '', start: today, times: [], rec: plainRec(vaccine ? 'year' : 'month', today), notify: vaccine ? [1440, 20160] : [0] };
}

// ——— Повторення ———

/** Готові варіанти, можливі для дати. */
export function presetsFor(start: string): ReadyPreset[] {
	return ['none', 'day', 'week', ...monthModes(start).map((m) => `month-${m}` as const), 'year'];
}

export function applyPreset(f: SeriesInput, p: ReadyPreset): SeriesInput {
	if (p === 'none') return { ...f, rec: null };
	const [freq, mode] = p.split('-') as [Rec['freq'], MonthMode?];
	return { ...f, rec: plainRec(freq, f.start, mode) };
}

export function presetOf(f: SeriesInput): Preset {
	return presetsFor(f.start).find((p) => sameRule(applyPreset(f, p).rec, f.rec)) ?? 'custom';
}

/** Відкрита подія: форма, з якою її відкрили, її день за правилом і початок серії. */
export type Opened = { form: SeriesInput; keyDate: string; ruleStart: string };

/** Ні дати, ні правила не міняли: далі все йде за графіком серії, а не від дати цієї події. */
const untouched = (f: SeriesInput, opened?: Opened): opened is Opened =>
	!!opened && f.start === opened.form.start && sameRule(f.rec, opened.form.rec);

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const presetText = (f: SeriesInput, p: ReadyPreset) => (p === 'none' ? 'Не повторювати' : capital(ruleText(applyPreset(f, p), f.start)));

const PRESETS: readonly ReadyPreset[] = ['none', 'day', 'week', 'month-date', 'month-nth', 'month-last', 'year'];
const MODES: readonly MonthMode[] = ['date', 'nth', 'last'];

/** Список «Повторення» з підписами й обране в ньому. Незмінене правило називається за серією: «30 числа», хоч подія 28 лютого. */
export function presetChoices(f: SeriesInput, opened?: Opened): { preset: Preset; options: [ReadyPreset, string][] } {
	const own = untouched(f, opened) ? { ...f, start: opened.ruleStart } : f;
	const preset = presetOf(own);
	const possible = presetsFor(f.start);
	const options = PRESETS.filter((p) => p === preset || possible.includes(p)).map((p): [ReadyPreset, string] => [p, presetText(p === preset ? own : f, p)]);
	return { preset, options };
}

/** Дні місяця для «Налаштувати…»: 'в останню середу'. Режим серії, поки дату не міняли, теж називається за серією. */
export function modeChoices(f: SeriesInput, opened?: Opened): [MonthMode, string][] {
	const before = opened && f.start === opened.form.start && opened.form.rec?.freq === 'month' ? opened.form.rec.mode : null;
	const possible = monthModes(f.start);
	return MODES.filter((m) => m === before || possible.includes(m)).map((m) => {
		const start = m === before ? opened!.ruleStart : f.start;
		return [m, ruleText({ start, rec: plainRec('month', start, m) }, start).replace('щомісяця ', '')];
	});
}

const UNITS: Record<Rec['freq'] | 'time', [string, string, string]> = {
	day: ['день', 'дні', 'днів'],
	week: ['тиждень', 'тижні', 'тижнів'],
	month: ['місяць', 'місяці', 'місяців'],
	year: ['рік', 'роки', 'років'],
	time: ['раз', 'рази', 'разів']
};

/** Слово у формі, що пасує до числа, без самого числа: 5 → 'тижнів'. */
export const unitText = (n: number, unit: Rec['freq'] | 'time'): string => plural(n, ...UNITS[unit]).replace(/^\d+ /, '');

/** Інша одиниця повторення; крок і закінчення лишаються. */
export function setFreq(f: SeriesInput, freq: Rec['freq']): SeriesInput {
	const { n, end } = f.rec ?? plainRec(freq, f.start);
	return { ...f, rec: { ...plainRec(freq, f.start), n, end } };
}

/** Нова дата; правило йде за нею через movedRec. */
export function setStart(f: SeriesInput, start: string): SeriesInput {
	return { ...f, start, rec: movedRec(f.rec, f.start, start) };
}

// ——— Години й сповіщення ———

const isShort = (n: number) => n === 30 || n === 60;

/** Сповіщення, можливі для події з годиною чи без. */
export const notifyOptions = (timed: boolean): number[] => NOTIFY.filter((n) => timed || !isShort(n));

export function notifyText(n: number, timed: boolean): string {
	if (n === 0) return timed ? 'у момент події' : 'того ж дня о 09:00';
	return { 30: 'за 30 хвилин', 60: 'за годину', 1440: 'за день', 10080: 'за тиждень', 20160: 'за 2 тижні' }[n] ?? '';
}

/** Без годин сповіщення 30 і 60 хв стають 0, без повторів. */
export function setTimes(f: SeriesInput, times: string[]): SeriesInput {
	const notify = times.length ? f.notify : [...new Set(f.notify.map((n) => (isShort(n) ? 0 : n)))];
	return { ...f, times, notify };
}

const plusHours = (time: string, hours: number) => `${String((Number(time.slice(0, 2)) + hours) % 24).padStart(2, '0')}${time.slice(2)}`;

/** Година, яку пропонує «Додати час»: перша 09:00, друга через 12 годин, далі через 4. */
export function nextTime(times: string[]): string {
	const last = times.at(-1);
	if (!last) return '09:00';
	let time = plusHours(last, times.length === 1 ? 12 : 4);
	for (let i = 0; i < MAX_TIMES && times.includes(time); i++) time = plusHours(time, 4);
	return time;
}

// ——— Найближчі дати й «лише ця подія» ———

/** Чотири найближчі дати від обраної. */
export function previewDates(f: SeriesInput, opened?: Opened): string[] {
	const { rec } = f;
	// Інше закінчення відліку не міняє: дні йдуть від початку серії, якщо сама подія до нього встигає.
	const sameDays = !!opened && f.start === opened.form.start && sameRule(endless(rec), endless(opened.form.rec));
	const inRule = sameDays && !!rec && seriesDates({ start: opened.ruleStart, rec }, opened.keyDate).includes(opened.keyDate);
	if (!inRule && !untouched(f, opened)) return daysFrom(f, f.start, PREVIEW_DATES);
	if (!rec || !opened) return [f.start];
	const after = opened.keyDate > f.start ? opened.keyDate : f.start;
	return [f.start, ...daysFrom({ start: opened.ruleStart, rec }, addDays(after, 1), PREVIEW_DATES - 1)];
}

/**
 * Чи можна зберегти лише цю подію: те саме, що thisAllowed на сервері, але без серії.
 * opened — форма, з якою подію відкрили; others — години серії без години самої події.
 */
export function thisOnly(opened: SeriesInput, others: string[], f: SeriesInput): boolean {
	const list = (values: (string | number)[]) => [...new Set(values)].sort().join();
	const same = opened.kind === f.kind && opened.note === f.note && list(opened.notify) === list(f.notify);
	if (!same || !sameRule(movedRec(opened.rec, opened.start, f.start), f.rec)) return false;
	if (list(opened.times) === list(f.times)) return true;
	return others.every((t) => f.times.includes(t)) && f.times.filter((t) => !others.includes(t)).length <= 1;
}
