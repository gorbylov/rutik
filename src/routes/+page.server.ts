import { fail } from '@sveltejs/kit';
import { config } from '#lib/server/config.ts';
import { sendSlack } from '#lib/server/slack.ts';
import { deleteAccidentAction, editAccidentAction } from '#lib/server/accidents/actions.ts';
import { accidentsBetween, createAccident, validateAccident } from '#lib/server/accidents/repo.ts';
import { deleteWalkAction, editWalkAction } from '#lib/server/walks/actions.ts';
import { WalkInputError, createWalk, lastPeeAt, recentWalks, validateCounts } from '#lib/server/walks/repo.ts';
import { people as schedulePeople, scheduleCells } from '#lib/server/schedule/repo.ts';
import { toAccidentView, toCellView, toView } from '#lib/server/walks/view.ts';
import { slackAccidentText } from '#lib/walks/accidents.ts';
import { dayCells } from '#lib/walks/cells.ts';
import { nextWalk } from '#lib/walks/forecast.ts';
import { ago, marksText, slackWalkText } from '#lib/walks/format.ts';
import { turnOf, weekdayOf, whoOf } from '#lib/walks/schedule.ts';
import { addDays, dogDate, dogDayStart, fmtTime, slotOf, toLocalInput } from '#lib/walks/time.ts';
import { DEFAULT_PEE_BY_SLOT } from '#lib/walks/types.ts';
import type { Slot } from '#lib/walks/types.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const s = config.settings;
	const now = new Date();
	const today = dogDate(now, s);
	const meId = locals.user!.id;
	const [recent, peeAt, accidents, people, cells] = await Promise.all([
		recentWalks(now, s),
		lastPeeAt(),
		accidentsBetween(dogDayStart(today, s), dogDayStart(addDays(today, 1), s)),
		schedulePeople(),
		scheduleCells()
	]);
	const next = nextWalk(recent, now, s);
	const turn = turnOf(cells, people, meId, next, today);
	const who = (slot: Slot) => whoOf(cells, people, meId, weekdayOf(today), slot);
	const rows = new Map(recent.map((w) => [w.id, w]));
	const last = recent.at(-1) ?? null;
	return {
		last: last && { ...toView(last, s), walkedAt: last.walkedAt.toISOString(), marksText: marksText(last), ago: ago(last.walkedAt, now, s) },
		// Домашні записи сюди не потрапляють: комірки, лічильник і прогноз рахуються лише з прогулянок.
		cells: dayCells(recent, now, s).map((c) => toCellView(c, rows, s, who)),
		walkCount: recent.filter((w) => dogDate(w.walkedAt, s) === today).length,
		accidents: accidents.map((a) => toAccidentView(a, s)),
		lastPeeAt: peeAt?.toISOString() ?? null,
		nextAt: next.at.toISOString(),
		turn: turn && { ...turn, time: fmtTime(next.at, s.tz) },
		// Форма запису відкривається зі звичним числом пісів для поточного часу доби.
		defaultPee: DEFAULT_PEE_BY_SLOT[slotOf(now, s)],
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
	/** «Нашкодила вдома»: запис із поточним часом. Slack не затримує відповідь. */
	accident: async ({ request, locals }) => {
		const user = locals.user!;
		const form = await request.formData();
		let input;
		try {
			input = validateAccident(form.get('place'), form.get('pee'), form.get('poo'));
		} catch (e) {
			if (e instanceof WalkInputError) return fail(400, { message: e.message });
			throw e;
		}
		const { accident, created } = await createAccident({ userId: user.id, ...input, now: new Date() });
		if (created) {
			void Promise.resolve()
				.then(() => sendSlack(slackAccidentText(accident, user.displayName, config.settings)))
				.catch(() => {});
		}
		return { ok: true, created, time: fmtTime(accident.happenedAt, config.settings.tz), place: accident.place };
	},
	edit: async ({ request }) => editWalkAction(await request.formData(), new Date()),
	delete: async ({ request }) => deleteWalkAction(await request.formData()),
	editAccident: async ({ request }) => editAccidentAction(await request.formData(), new Date()),
	deleteAccident: async ({ request }) => deleteAccidentAction(await request.formData())
};
