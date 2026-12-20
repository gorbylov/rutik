import { fail } from '@sveltejs/kit';
import { overview, parseStage } from '#lib/server/training/overview.ts';
import { addCue, setCut, setStage } from '#lib/server/training/repo.ts';
import { config } from '#lib/server/config.ts';
import { dogDate } from '#lib/walks/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => overview(locals.user!.id, new Date());

export const actions: Actions = {
	/** «Мінус 40%»: наступна сесія рахується від меншого рівня. */
	cut: async () => {
		await setCut(true, new Date());
		return { ok: true };
	},
	/** Сигнал відходу: спокійна чи ні реакція. */
	cue: async ({ request }) => {
		const calm = (await request.formData()).get('calm');
		if (calm !== '1' && calm !== '0') return fail(400, { message: 'Невірні дані.' });
		const now = new Date();
		await addCue(dogDate(now, config.settings), calm === '1');
		return { ok: true };
	},
	stage: async ({ request }) => {
		const stage = parseStage((await request.formData()).get('stage'));
		if (stage === null) return fail(400, { message: 'Невірний етап.' });
		await setStage(stage, new Date());
		return { ok: true };
	}
};
