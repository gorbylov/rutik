import { addMonths, localNow } from '#lib/health/dates.ts';
import { isDate } from '#lib/health/input.ts';
import { findOccurrence } from '#lib/health/recurrence.ts';
import { agenda } from '#lib/health/status.ts';
import { config } from '#lib/server/config.ts';
import { healthActions, toEventView, type EventView } from '#lib/server/health/actions.ts';
import { listSeries } from '#lib/server/health/repo.ts';
import type { Actions, PageServerLoad } from './$types';

const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];

export const load: PageServerLoad = async ({ url }) => {
	const now = localNow(new Date(), config.settings.tz);
	const raw = url.searchParams.get('month');
	const month = raw && isDate(`${raw}-01`) ? raw : null;
	const shown = month ?? now.date.slice(0, 7);
	const step = (n: number) => addMonths(`${shown}-01`, n).slice(0, 7);

	const list = await listSeries();
	const view = agenda(list, now, month);
	const byId = new Map(list.map((s) => [s.id, s]));
	const events: Record<string, EventView> = {};
	for (const { o } of [...view.pinned, ...view.days.flatMap((d) => d.rows)]) {
		const s = byId.get(o.seriesId)!;
		events[`${o.seriesId}/${o.keyDate}/${o.keyIdx}`] = toEventView(s, findOccurrence(s, o)!, now);
	}
	return {
		today: now.date,
		month,
		title: `${MONTHS[Number(shown.slice(5)) - 1]} ${shown.slice(0, 4)}`,
		prev: step(-1),
		next: step(1),
		agenda: view,
		events
	};
};

export const actions: Actions = { ...healthActions };
