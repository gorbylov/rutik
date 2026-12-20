import { fail } from '@sveltejs/kit';
import { allSessions } from '#lib/server/training/overview.ts';
import { deleteSession } from '#lib/server/training/repo.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({ sessions: await allSessions(new Date()) });

export const actions: Actions = {
	delete: async ({ request }) => {
		const raw = (await request.formData()).get('id');
		const id = typeof raw === 'string' && /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
		if (!id || !(await deleteSession(id))) return fail(404, { message: 'Цієї сесії вже немає.' });
		return { ok: true };
	}
};
