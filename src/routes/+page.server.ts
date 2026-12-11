import { fail } from '@sveltejs/kit';
import { config } from '#lib/server/config.ts';
import { sendSlack } from '#lib/server/slack.ts';
import { deleteWalkAction, editWalkAction } from '#lib/server/walks/actions.ts';
import { WalkInputError, createWalk, lastPeeAt, recentWalks, validateCounts } from '#lib/server/walks/repo.ts';
import { toView } from '#lib/server/walks/view.ts';
import { nextWalk } from '#lib/walks/forecast.ts';
import { ago, marksText, slackWalkText } from '#lib/walks/format.ts';
import { dogDate, fmtTime, toLocalInput } from '#lib/walks/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const s = config.settings;
	const now = new Date();
	const [recent, peeAt] = await Promise.all([recentWalks(now, s), lastPeeAt()]);
	const today = dogDate(now, s);
	const last = recent.at(-1) ?? null;
	return {
		last: last && { ...toView(last, s), walkedAt: last.walkedAt.toISOString(), marksText: marksText(last), ago: ago(last.walkedAt, now, s) },
		today: recent.filter((w) => dogDate(w.walkedAt, s) === today).map((w) => toView(w, s)),
		lastPeeAt: peeAt?.toISOString() ?? null,
		nextAt: nextWalk(recent, now, s).at.toISOString(),
		maxLocalInput: toLocalInput(now, s.tz)
	};
};

export const actions: Actions = {
	/** «Рутік вигуляна»: запис із поточним часом. Slack не затримує відповідь. */
	walk: async ({ request, locals }) => {
		const user = locals.user!;
		const form = await request.formData();
		let counts;
		try {
			counts = validateCounts(form.get('pee'), form.get('poo'));
		} catch (e) {
			if (e instanceof WalkInputError) return fail(400, { message: e.message });
			throw e;
		}
		const { walk, created } = await createWalk({ userId: user.id, ...counts, now: new Date() });
		if (created) {
			void Promise.resolve()
				.then(() => sendSlack(slackWalkText(walk, user.displayName, config.settings)))
				.catch(() => {});
		}
		return { ok: true, created, time: fmtTime(walk.walkedAt, config.settings.tz) };
	},
	edit: async ({ request }) => editWalkAction(await request.formData(), new Date()),
	delete: async ({ request }) => deleteWalkAction(await request.formData())
};
