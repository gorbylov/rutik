// Нагадування про таблетки й вакцини: що надіслати зараз і якими словами. Чисті функції.
// Моменти рахуються за місцевим годинником, тож переведення годинника їх не зсуває.
import { addDays } from '../walks/time';
import { clockOf, daysBetween, fmtDate, nDays, relDay } from './dates';
import { occurrences } from './recurrence';
import { coveredByLater, isDue, KIND_EMOJI, minutesSince, nextAfter, pendingOf } from './status';
import type { Key, LocalNow, Occurrence, Series } from './types';

/** reminder: '0' | '30' | … | 'late:2026-12-30'. dueAt — час події; без години — її день і 09:00. */
export type Reminder = Key & { dueAt: string; reminder: string; text: string };

const DAY_MIN = 1440;
/** Від цієї години відлік для події без часу; о ній же щодня нагадує прострочене. */
const MORNING = '09:00';
/** Старші моменти (сервер не працював) пропускаються. */
const WINDOW_MIN = 120;
const LATE_DAYS = 7;
const WEEK_AHEAD: Record<number, string> = { 10080: 'за тиждень', 20160: 'за 2 тижні' };

function offsetsFor(s: Series, o: Occurrence): number[] {
	return s.notify.filter((m) => (o.time || (m !== 30 && m !== 60)) && !(o.booked && m in WEEK_AHEAD));
}

/** Подія з моменту передачі графіка вже належить іншій серії (як momentOf в edit.ts: без години — 00:00). */
const handedOver = (s: Series, o: Occurrence) => !!s.continuedAt && `${o.date}T${o.time ?? '00:00'}` >= s.continuedAt;

function ownText(o: Occurrence, offset: number, today: string): string {
	const far = WEEK_AHEAD[offset];
	const day = far ? `${far}, ${fmtDate(o.date, today)}` : relDay(o.date, today);
	const clock = o.time ? ` о ${o.time}` : '';
	const book = far && o.kind === 'vaccine' ? ' Час записатися до лікаря.' : '';
	return `${KIND_EMOJI[o.kind]} ${o.title}: ${day}${clock}.${book}`;
}

function seriesReminders(s: Series, now: LocalNow): Reminder[] {
	// Серію продовжила інша: ця вже мовчить.
	if (s.continuedAt && clockOf(now) >= s.continuedAt) return [];

	const createdAgo = minutesSince(s.createdAt.slice(0, 10), s.createdAt.slice(11), now);
	/** Чи момент, що настав `ago` хвилин тому, ще свіжий і не раніший за створення серії. */
	const fresh = (ago: number) => ago >= 0 && ago <= WINDOW_MIN && ago <= createdAgo;
	const out: Reminder[] = [];
	const add = (o: Occurrence, reminder: string, text: string) =>
		out.push({ seriesId: o.seriesId, keyDate: o.keyDate, keyIdx: o.keyIdx, dueAt: `${o.date}T${o.time ?? MORNING}`, reminder, text });

	const pending = pendingOf(s, now);
	const ahead = Math.ceil(Math.max(0, ...s.notify) / DAY_MIN);
	const future = occurrences([s], now.date, addDays(now.date, ahead)).filter(
		(o) => !o.dose && !o.orphan && !isDue(o, now) && !coveredByLater(s, o) && !handedOver(s, o)
	);
	for (const o of pending ? [pending, ...future] : future) {
		for (const offset of offsetsFor(s, o)) {
			if (fresh(minutesSince(o.date, o.time ?? MORNING, now) + offset)) add(o, String(offset), ownText(o, offset, now.date));
		}
	}

	if (pending) {
		const days = daysBetween(pending.date, now.date);
		const ago = minutesSince(now.date, MORNING, now);
		// Прострочена на сам момент нагадування: від події минула повна доба.
		const late = minutesSince(pending.date, pending.time ?? '00:00', now) - ago >= DAY_MIN;
		if (late && days <= LATE_DAYS && fresh(ago)) {
			add(pending, `late:${now.date}`, `${KIND_EMOJI[pending.kind]} ${pending.title}: досі не дано, прострочено ${nDays(days)}.`);
		}
	}
	return out;
}

/** Нагадування, момент яких настав не раніше ніж 120 хв тому й не раніше за createdAt серії. */
export function dueReminders(list: Series[], now: LocalNow): Reminder[] {
	return list.flatMap((s) => seriesReminders(s, now));
}

/** Повідомлення після запису: що дано, ким і коли наступна (минулі недані події наступними не називаються). */
export function givenText(s: Series, o: Occurrence, userName: string, today: string): string {
	const from = o.date < today ? { ...o, date: addDays(today, -1), time: '23:59' } : o;
	const next = nextAfter(s, from);
	let tail = '';
	if (next?.date === today) tail = ` Наступна сьогодні${next.time ? ` о ${next.time}` : ''}.`;
	else if (next) tail = ` Наступна ${fmtDate(next.date, today)}.`;
	return `${KIND_EMOJI[o.kind]} ${o.title}: дано, ${userName}.${tail}`;
}
