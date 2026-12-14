import { config } from '#lib/server/config.ts';
import { deleteAccidentAction, editAccidentAction } from '#lib/server/accidents/actions.ts';
import { deleteWalkAction, editWalkAction } from '#lib/server/walks/actions.ts';
import { historyPage } from '#lib/server/walks/repo.ts';
import { toAccidentView, toView, type HistoryEntry } from '#lib/server/walks/view.ts';
import { dayTitle } from '#lib/walks/format.ts';
import { toLocalInput } from '#lib/walks/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const s = config.settings;
	const now = new Date();
	const raw = url.searchParams.get('p') ?? '';
	const history = await historyPage(/^\d{1,6}$/.test(raw) ? +raw : 0, s);
	return {
		days: history.days.map((d) => {
			// Один список дня за спаданням часу; at потрібен лише для впорядкування.
			const entries: (HistoryEntry & { at: number })[] = [
				...d.walks.map((w) => ({ kind: 'walk' as const, at: w.walkedAt.getTime(), ...toView(w, s) })),
				...d.accidents.map((a) => ({ kind: 'accident' as const, at: a.happenedAt.getTime(), ...toAccidentView(a, s) }))
			];
			entries.sort((a, b) => b.at - a.at);
			return {
				title: dayTitle(d.dogDate, now, s),
				count: d.walks.length,
				homeCount: d.accidents.length,
				entries: entries.map(({ at: _at, ...entry }): HistoryEntry => entry)
			};
		}),
		page: history.page,
		pages: history.pages,
		maxLocalInput: toLocalInput(now, s.tz)
	};
};

export const actions: Actions = {
	edit: async ({ request }) => editWalkAction(await request.formData(), new Date()),
	delete: async ({ request }) => deleteWalkAction(await request.formData()),
	editAccident: async ({ request }) => editAccidentAction(await request.formData(), new Date()),
	deleteAccident: async ({ request }) => deleteAccidentAction(await request.formData())
};
