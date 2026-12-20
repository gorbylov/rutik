import { fail } from '@sveltejs/kit';
import { overview, parseStage } from '#lib/server/training/overview.ts';
import { getState, setCheck, setGoal, setStage } from '#lib/server/training/repo.ts';
import { STAGES } from '#lib/training/stages.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => overview(locals.user!.id, new Date());

export const actions: Actions = {
	stage: async ({ request }) => {
		const stage = parseStage((await request.formData()).get('stage'));
		if (stage === null) return fail(400, { message: 'Невірний етап.' });
		await setStage(stage, new Date());
		return { ok: true };
	},
	/** Галочка ручної умови поточного етапу. */
	check: async ({ request }) => {
		const form = await request.formData();
		const item = form.get('item'), on = form.get('on');
		const { stage } = await getState(new Date());
		const n = typeof item === 'string' && /^\d{1,3}$/.test(item) ? Number(item) : -1;
		if (n < 0 || n >= STAGES[stage].manual.length || (on !== '1' && on !== '0')) return fail(400, { message: 'Невірні дані.' });
		await setCheck(stage, n, on === '1');
		return { ok: true };
	},
	/** Ціль етапів 6–7 у годинах. */
	goal: async ({ request }) => {
		const hours = (await request.formData()).get('hours');
		if (typeof hours !== 'string' || !/^[1-8]$/.test(hours)) return fail(400, { message: 'Невірні дані.' });
		await setGoal(Number(hours) * 3600, new Date());
		return { ok: true };
	}
};
