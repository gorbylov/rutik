import { fail, redirect } from '@sveltejs/kit';
import { config } from '#lib/server/config.ts';
import { sendSlack } from '#lib/server/slack.ts';
import { overview, parseStage, partnerOf, pastOf, viewOf } from '#lib/server/training/overview.ts';
import { getState, listSessions, saveSession } from '#lib/server/training/repo.ts';
import { parseExits } from '#lib/training/session.ts';
import { targetOf } from '#lib/training/stages.ts';
import { counted, streak as streakOf, twoFails } from '#lib/training/progress.ts';
import { effectText, quipResult, slackProbeText, slackSessionText } from '#lib/training/texts.ts';
import { dogDate } from '#lib/walks/time.ts';
import type { Actions, PageServerLoad } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 86_400_000;
const bad = () => fail(400, { message: 'Невірні дані сесії.' });

export const load: PageServerLoad = async ({ locals }) => {
	const o = await overview(locals.user!.id, new Date());
	// Етап 1 — сигнали, а не виходи.
	if (o.stage === 1) redirect(303, '/alone');
	return { stage: o.stage, target: o.target, base: o.base, probe: o.stage === 0, lastWalkToday: o.lastWalkToday, partner: o.partner };
};

export const actions: Actions = {
	/** Зберігає сесію й відповідає підсумком. Slack не затримує відповідь. */
	save: async ({ request, locals }) => {
		const user = locals.user!;
		const form = await request.formData();
		const clientId = form.get('clientId');
		const stage = parseStage(form.get('stage'));
		const exits = parseExits(form.get('exits'));
		const startedRaw = form.get('startedAt');
		// Етап 1 — сигнали, а не виходи; етап 0 — один вихід зі зривом.
		if (typeof clientId !== 'string' || !UUID.test(clientId) || stage === null || stage === 1 || !exits) return bad();
		if (stage === 0 && (exits.length !== 1 || exits[0].r !== 'fail')) return bad();
		const ms = typeof startedRaw === 'string' && /^\d{1,16}$/.test(startedRaw) ? Number(startedRaw) : NaN;
		if (!Number.isFinite(ms) || Number.isNaN(new Date(ms).getTime())) return bad();
		const now = new Date();
		const startedAt = ms > now.getTime() || ms < now.getTime() - DAY_MS ? now : new Date(ms);

		const { id, created } = await saveSession({ clientId, stage, userId: user.id, startedAt, endedAt: now, exits });
		if (stage === 0) {
			if (created) {
				void Promise.resolve()
					.then(() => sendSlack(slackProbeText(user.displayName, exits[0].s)))
					.catch(() => {});
			}
			return { ok: true, probe: true } as const;
		}

		// Підсумок — з бази після запису.
		const [state, rows, partner] = await Promise.all([getState(now), listSessions(), partnerOf(user.id)]);
		const row = rows.find((r) => r.id === id)!;
		const session = viewOf(row, dogDate(now, config.settings));
		const target = targetOf(stage, state.goalSec)!;
		const list = stage === state.stage ? counted(rows.map(pastOf), stage, state.stageSince) : [];
		const streak = streakOf(list, target);
		if (created) {
			void Promise.resolve()
				.then(() => sendSlack(slackSessionText({ by: user.displayName, stage, exits, target, streak })))
				.catch(() => {});
		}
		const effect = effectText({ state: session.state, longest: session.longest, target, streak, twoFails: twoFails(list) });
		return { ok: true, probe: false, summary: { session, target, streak, effect, quip: quipResult(session.state, exits.length), partner } } as const;
	}
};
