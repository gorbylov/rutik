// Нагадування: раз на хвилину перевіряємо, чи прогулянка запізнюється.
import cron from 'node-cron';
import { decideReminder } from '../walks/forecast';
import { slackReminderText } from '../walks/format';
import { weekdayOf } from '../walks/schedule';
import type { Slot } from '../walks/types';
import { addDays, dogDate } from '../walks/time';
import { config } from './config';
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
		try {
			await reminderTick(new Date());
		} catch (e) {
			console.error('Нагадування: перевірка не вдалася:', e instanceof Error ? e.message : e);
		} finally {
			running = false;
		}
	});
}
