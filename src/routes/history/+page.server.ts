import { config } from '#lib/server/config.ts';
import { deleteWalkAction, editWalkAction } from '#lib/server/walks/actions.ts';
import { historyPage } from '#lib/server/walks/repo.ts';
import { toView } from '#lib/server/walks/view.ts';
import { dayTitle } from '#lib/walks/format.ts';
import { toLocalInput } from '#lib/walks/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const s = config.settings;
	const now = new Date();
	const raw = url.searchParams.get('p') ?? '';
	const history = await historyPage(/^\d{1,6}$/.test(raw) ? +raw : 0, s);
	return {
		days: history.days.map((d) => ({
			title: dayTitle(d.dogDate, now, s),
			count: d.walks.length,
			walks: d.walks.map((w) => toView(w, s))
		})),
		page: history.page,
		pages: history.pages,
		maxLocalInput: toLocalInput(now, s.tz)
	};
};

export const actions: Actions = {
	edit: async ({ request }) => editWalkAction(await request.formData(), new Date()),
	delete: async ({ request }) => deleteWalkAction(await request.formData())
};
