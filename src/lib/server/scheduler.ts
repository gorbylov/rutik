// Нагадування: раз на хвилину перевіряємо, чи прогулянка запізнюється і чи час нагадати про таблетки й вакцини.
import cron from 'node-cron';
import { localNow } from '../health/dates';
import { dueReminders } from '../health/reminders';
import { decideReminder } from '../walks/forecast';
import { slackReminderText } from '../walks/format';
import { weekdayOf } from '../walks/schedule';
import type { Slot } from '../walks/types';
import { addDays, dogDate } from '../walks/time';
import { config } from './config';
import { listSeries, markHealthReminder } from './health/repo';
import { scheduleOwner } from './schedule/repo';
import { sendSlack } from './slack';
import { markReminderSent, recentWalks, sentReminderKeys } from './walks/repo';

/** Ім'я того, чия черга; без імені, якщо клітинка нічия або запит не вдався (нагадування важливіше за ім'я). */
async function turnName(date: string, slot: Slot): Promise<string | null> {
	try {
		return (await scheduleOwner(weekdayOf(date), slot))?.name ?? null;
	} catch (e) {
		console.error('Нагадування: не вдалося визначити чергу:', e instanceof Error ? e.message : e);
		return null;
	}
}

/** Один крок перевірки. 'silenced': нагадування припало на тихі години, ключ записано, у Slack нічого. */
export async function reminderTick(now: Date): Promise<'none' | 'sent' | 'silenced'> {
	const s = config.settings;
	const walks = await recentWalks(now, s);
	const today = dogDate(now, s);
	const sent = await sentReminderKeys([today, addDays(today, 1)]);
	const decision = decideReminder(walks, sent, now, s);
	if (!decision) return 'none';
	// Спершу позначка: якщо Slack недоступний, наступний тик не повторює нагадування.
	if (!(await markReminderSent(decision.dogDate, decision.slot, now))) return 'none';
	if (!decision.send) return 'silenced';
	await sendSlack(slackReminderText(walks.at(-1) ?? null, now, s, await turnName(decision.dogDate, decision.slot)));
	return 'sent';
}

const logError = (what: string, e: unknown) => console.error(`Нагадування: ${what}:`, e instanceof Error ? e.message : e);

/** Повертає, скільки повідомлень надіслано. Збій однієї серії чи повідомлення не зупиняє решту. */
export async function healthTick(now: Date): Promise<number> {
	const local = localNow(now, config.settings.tz);
	let count = 0;
	for (const s of await listSeries()) {
		try {
			for (const r of dueReminders([s], local)) {
				try {
					// Спершу позначка: якщо Slack недоступний, наступний тик не повторює нагадування.
					if ((await markHealthReminder(r, now)) && (await sendSlack(r.text))) count++;
				} catch (e) {
					logError(`не вдалося надіслати про серію ${s.id}`, e);
				}
			}
		} catch (e) {
			logError(`не вдалося перевірити серію ${s.id}`, e);
		}
	}
	return count;
}

const FLAG = Symbol.for('rutik.scheduler');

/** Запускає перевірку щохвилини. Повторний виклик (перезавантаження модулів у розробці) нічого не робить. */
export function startScheduler(): void {
	const g = globalThis as Record<symbol, unknown>;
	if (g[FLAG]) return;
	g[FLAG] = true;
	let running = false;
	cron.schedule('* * * * *', async () => {
		if (running) return;
		running = true;
		const now = new Date();
		try {
			// Окремі try: збій однієї перевірки не зупиняє другу.
			try {
				await reminderTick(now);
			} catch (e) {
				logError('перевірка прогулянок не вдалася', e);
			}
			try {
				await healthTick(now);
			} catch (e) {
				logError('перевірка здоров’я не вдалася', e);
			}
		} finally {
			running = false;
		}
	});
}
