// Форма події: заготовки, готові варіанти повторення, найближчі дати. Чисті функції, форму не змінюють.
import { plural } from '../walks/format';
import { weekdayOf } from '../walks/schedule';
import { addDays } from '../walks/time';
import { movedRec, sameRule } from './edit';
import { NOTIFY } from './input';
import { monthModes, ruleText } from './recurrence';
import { daysFrom } from './rekey';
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

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** 'Щомісяця в останню середу'. */
export function presetText(f: SeriesInput, p: ReadyPreset): string {
	return p === 'none' ? 'Не повторювати' : capital(ruleText(applyPreset(f, p), f.start));
}

/** 'в останню середу' — той самий режим місяця без слова «щомісяця». */
export function modeText(f: SeriesInput, mode: MonthMode): string {
	return ruleText({ start: f.start, rec: plainRec('month', f.start, mode) }, f.start).replace('щомісяця ', '');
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

/** Чотири найближчі дати від обраної. opened — відкрита подія: поки її не міняли, наступні йдуть за графіком, а не за візитом. */
export function previewDates(f: SeriesInput, opened?: { form: SeriesInput; keyDate: string }): string[] {
	const untouched = opened && f.rec && f.start === opened.form.start && sameRule(f.rec, opened.form.rec);
	if (!untouched || opened.keyDate === f.start) return daysFrom(f, f.start, PREVIEW_DATES);
	const after = opened.keyDate > f.start ? opened.keyDate : f.start;
	return [f.start, ...daysFrom({ start: opened.keyDate, rec: f.rec }, addDays(after, 1), PREVIEW_DATES - 1)];
}

/**
 * Чи можна зберегти лише цю подію: те саме, що thisAllowed на сервері, але без серії.
 * opened — форма, з якою подію відкрили; ownTime — година самої події.
 */
export function thisOnly(opened: SeriesInput, ownTime: string | null, f: SeriesInput): boolean {
	const list = (values: (string | number)[]) => [...new Set(values)].sort().join();
	const same = opened.kind === f.kind && opened.note === f.note && list(opened.notify) === list(f.notify);
	if (!same || !sameRule(movedRec(opened.rec, opened.start, f.start), f.rec)) return false;
	if (list(opened.times) === list(f.times)) return true;
	const others = opened.times.filter((t) => t !== ownTime);
	return others.every((t) => f.times.includes(t)) && f.times.filter((t) => !others.includes(t)).length <= 1;
}
