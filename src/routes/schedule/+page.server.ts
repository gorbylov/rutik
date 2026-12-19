import { fail } from '@sveltejs/kit';
import { config } from '#lib/server/config.ts';
import { people, scheduleCells, setScheduleCell } from '#lib/server/schedule/repo.ts';
import { recentWalks } from '#lib/server/walks/repo.ts';
import { nextWalk } from '#lib/walks/forecast.ts';
import { parseCell, weekdayOf } from '#lib/walks/schedule.ts';
import { dogDate } from '#lib/walks/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const s = config.settings;
	const now = new Date();
	const [list, cells, recent] = await Promise.all([people(), scheduleCells(), recentWalks(now, s)]);
	const next = nextWalk(recent, now, s);
	return {
		people: list,
		cells,
		// День тижня рахується від «собачого дня», а не від календарної доби.
		today: weekdayOf(dogDate(now, s)),
		next: { weekday: weekdayOf(next.dogDate), slot: next.slot }
	};
};

export const actions: Actions = {
	/** Призначає клітинку людині; вигадані поля й невідома людина дають 400. */
	set: async ({ request }) => {
		const form = await request.formData();
		const cell = parseCell(form.get('weekday'), form.get('slot'), form.get('userId'));
		if (!cell || !(await setScheduleCell(cell))) return fail(400, { message: 'Невірна клітинка.' });
		return { ok: true, ...cell };
	}
};
