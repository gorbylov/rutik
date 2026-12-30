// Form actions «Здоров'я», спільні для головної та /health, і вигляд події для шторки.
import { fail, type Actions, type RequestEvent } from '@sveltejs/kit';
import { localNow } from '../../health/dates';
import { bookVisit, deleteFrom, editSeries, openedForm, type Change, type Scope, shiftNext, shiftOffer, thisAllowed } from '../../health/edit';
import { isDate, isTime, parseSeries } from '../../health/input';
import { findOccurrence, occurrences, ruleText } from '../../health/recurrence';
import { givenText } from '../../health/reminders';
import { lastDose, statusOf, type Status } from '../../health/status';
import type { Dose, Key, LocalNow, Occurrence, Series, SeriesInput } from '../../health/types';
import { addDays } from '../../walks/time';
import { config } from '../config';
import { sendSlack } from '../slack';
import { createSeries, giveDose, mutate, removeDose, undo } from './repo';

/** Усе, що потрібно шторці події й формі. */
export type EventView = {
	key: Key;
	occurrence: Occurrence;
	status: Status;
	rule: string;
	repeats: boolean;
	/** Значення форми: start — дата цієї події; times з урахуванням перенесення. */
	form: SeriesInput;
	/** Початок серії: незмінене правило називається й продовжується за ним, а не за датою цієї події. */
	ruleStart: string;
	last: Dose | null;
	ownTime: string | null;
	/** Перша видима подія серії. */
	firstDay: boolean;
};

/** Межа дат в input.ts: раніших подій не буває. */
const FIRST_DAY = '2000-01-01';

/** Перша видима подія серії; upto — дата будь-якої її видимої події. */
function firstOf(s: Series, upto: string): Occurrence | undefined {
	// Зазвичай вона біля початку серії, тож усю серію перебирати не треба.
	const near = addDays(s.start, 400);
	return (near < upto ? occurrences([s], FIRST_DAY, near)[0] : undefined) ?? occurrences([s], FIRST_DAY, upto)[0];
}

/** Вигляди подій однієї серії: спільне для них рахується один раз. status — якщо вже відомий. */
export function seriesViews(s: Series, now: LocalNow): (o: Occurrence, status?: Status) => EventView {
	const rule = ruleText(s, now.date);
	const last = lastDose(s);
	let first: Occurrence | undefined;
	return (o, status = statusOf(o, s, now)) => {
		const { seriesId, keyDate, keyIdx } = o;
		first ??= firstOf(s, o.date);
		return {
			key: { seriesId, keyDate, keyIdx },
			occurrence: o,
			status,
			rule,
			repeats: !!s.rec,
			form: openedForm(s, o),
			ruleStart: s.start,
			last,
			ownTime: o.time,
			firstDay: first?.keyDate === keyDate && first.keyIdx === keyIdx
		};
	};
}

export function toEventView(s: Series, o: Occurrence, now: LocalNow): EventView {
	return seriesViews(s, now)(o);
}

const INVALID = 'Невірні дані події.';
const BAD_DATE = 'Невірна дата.';
const CHANGED = 'Графік змінився. Перевірте список.';
const MAX_ID = 2_147_483_647;
const MAX_NOTE = 300;

const invalid = (message = INVALID) => fail(400, { message });
const changed = () => fail(409, { message: CHANGED });

/** Текстове поле; null — поля немає або це файл. */
const text = (form: FormData, name: string): string | null => {
	const v = form.get(name);
	return typeof v === 'string' ? v : null;
};

/** Перевіряється до будь-якого пошуку: findOccurrence з хибною датою не завершується. */
function parseKey(form: FormData): Key | null {
	const id = text(form, 'seriesId') ?? '';
	const keyDate = text(form, 'keyDate') ?? '';
	const idx = text(form, 'keyIdx') ?? '';
	const ok = /^\d{1,10}$/.test(id) && +id >= 1 && +id <= MAX_ID && isDate(keyDate) && /^[0-3]$/.test(idx);
	return ok ? { seriesId: +id, keyDate, keyIdx: +idx } : null;
}

const parseScope = (v: string | null): Scope | null => (v === 'this' || v === 'next' || v === 'all' ? v : null);

/** Ключі в сталому порядку: порядок полів на порівняння не впливає. */
const canonical = (v: unknown): string =>
	JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

/** Форма, якою її відкрили; null — не JSON об’єкта. */
function parseOpened(raw: string | null): object | null {
	try {
		const v: unknown = JSON.parse(raw ?? '');
		return typeof v === 'object' && v !== null && !Array.isArray(v) ? v : null;
	} catch {
		return null;
	}
}

const localTime = (at: Date) => localNow(at, config.settings.tz);

/**
 * Зміна однієї події: fn бачить заблоковану серію. Рядок — текст для 400; null — нема чого міняти,
 * бо графік тим часом змінився.
 */
async function change(key: Key, at: Date, fn: (s: Series, o: Occurrence, now: LocalNow) => Change | string | null) {
	let rejected: string | null = null;
	const r = await mutate(key.seriesId, at, (s) => {
		const o = findOccurrence(s, key);
		const result = o && fn(s, o, localTime(at));
		if (typeof result !== 'string') return result;
		rejected = result;
		return null;
	});
	if (r.ok) return { ok: true as const, undoId: r.undoId };
	return rejected ? invalid(rejected) : changed();
}

/** Повідомлення й пропозиція зсуву з того стану, який щойно записано. */
function afterGive(series: Series, o: Occurrence, userName: string, today: string) {
	const message = givenText(series, o, userName, today);
	// Slack не затримує відповідь.
	void Promise.resolve()
		.then(() => sendSlack(message))
		.catch(() => {});
	return shiftOffer(series, o, o.dose!.givenDate);
}

export const healthActions = {
	healthGive: async ({ request, locals }: RequestEvent) => {
		const user = locals.user!;
		const form = await request.formData();
		const key = parseKey(form);
		// Примітки може не бути.
		const note = form.has('note') ? text(form, 'note')?.trim() : '';
		if (!key || note === undefined || note.length > MAX_NOTE || note.includes('\0')) return invalid();
		const now = new Date();
		const today = localTime(now).date;
		const givenDate = text(form, 'givenDate');
		if (!isDate(givenDate) || givenDate > today) return invalid(BAD_DATE);
		const r = await giveDose(key, { userId: user.id, givenDate, note, now });
		if (r.status === 'gone') return changed();
		if (r.status === 'already') return fail(409, { message: `Вже дано: ${r.dose.userName}, ${r.dose.givenAt.slice(11)}` });
		return { ok: true, undoId: r.undoId, shift: afterGive(r.series, r.occurrence, user.displayName, today) };
	},
	healthUngive: async ({ request }: RequestEvent) => {
		const key = parseKey(await request.formData());
		if (!key) return invalid();
		const r = await removeDose(key, new Date());
		return r.ok ? { ok: true, undoId: r.undoId } : changed();
	},
	/** День береться із запису в базі, а не з форми. */
	healthShift: async ({ request }: RequestEvent) => {
		const key = parseKey(await request.formData());
		if (!key) return invalid();
		return change(key, new Date(), (s, o, now) => (o.dose ? shiftNext(s, o, o.dose.givenDate, now) : null));
	},
	healthBook: async ({ request }: RequestEvent) => {
		const form = await request.formData();
		const key = parseKey(form);
		const raw = text(form, 'time');
		const time = raw || null;
		if (!key || raw === null || (time !== null && !isTime(time))) return invalid();
		const at = new Date();
		const date = text(form, 'date');
		if (!isDate(date) || date < localTime(at).date) return invalid(BAD_DATE);
		// Дана тим часом вакцина — це вже змінений графік (409), а таблетку не записують ніколи (400).
		return change(key, at, (s, o, now) => (s.kind !== 'vaccine' ? INVALID : o.dose ? null : bookVisit(s, o, date, time, now)));
	},
	healthCreate: async ({ request }: RequestEvent) => {
		const parsed = parseSeries(text(await request.formData(), 'series'));
		if (!parsed.ok) return invalid(parsed.message);
		const { undoId } = await createSeries(parsed.value, new Date());
		return { ok: true, undoId };
	},
	healthEdit: async ({ request }: RequestEvent) => {
		const form = await request.formData();
		const key = parseKey(form);
		const scope = parseScope(text(form, 'scope'));
		const opened = parseOpened(text(form, 'opened'));
		const series = text(form, 'series');
		if (!key || !scope || !opened || series === null) return invalid();
		return change(key, new Date(), (s, o, now) => {
			if (o.orphan) return INVALID;
			const current = openedForm(s, o);
			// Поки форма була відкрита, подію змінили: зберегти стару форму означало б стерти ту зміну.
			if (canonical(opened) !== canonical(current)) return null;
			const parsed = parseSeries(series, current);
			if (!parsed.ok) return parsed.message;
			if (scope === 'this' && !thisAllowed(s, o, parsed.value)) return INVALID;
			return editSeries(s, o, parsed.value, scope, now);
		});
	},
	healthDelete: async ({ request }: RequestEvent) => {
		const form = await request.formData();
		const key = parseKey(form);
		const scope = parseScope(text(form, 'scope'));
		if (!key || !scope) return invalid();
		return change(key, new Date(), (s, o, now) => (o.orphan ? INVALID : deleteFrom(s, o, scope, now)));
	},
	healthUndo: async ({ request }: RequestEvent) => {
		const undoId = text(await request.formData(), 'undoId');
		if (undoId === null) return invalid();
		return (await undo(undoId, new Date())) ? { ok: true } : changed();
	}
} satisfies Actions;
