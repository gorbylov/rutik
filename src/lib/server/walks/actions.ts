// Спільні form actions редагування й видалення для головного екрана та історії.
import { fail, type ActionFailure } from '@sveltejs/kit';
import { parseLocalInput } from '../../walks/time';
import { config } from '../config';
import { WalkInputError, deleteWalk, updateWalk, validateCounts } from './repo';

type Result = { ok: true } | ActionFailure<{ message: string }>;

const GONE = 'Цієї прогулянки вже немає.';

function walkId(form: FormData): number | null {
	const raw = form.get('id');
	return typeof raw === 'string' && /^\d{1,9}$/.test(raw) ? +raw : null;
}

/** Поля: id, walkedAt (datetime-local у поясі застосунку), pee, poo. */
export async function editWalkAction(form: FormData, now: Date): Promise<Result> {
	const id = walkId(form);
	if (id === null) return fail(404, { message: GONE });
	const raw = form.get('walkedAt');
	const walkedAt = typeof raw === 'string' ? parseLocalInput(raw, config.settings.tz) : null;
	if (!walkedAt) return fail(400, { message: 'Вкажіть дату й час прогулянки.' });
	try {
		const counts = validateCounts(form.get('pee'), form.get('poo'));
		const found = await updateWalk(id, { walkedAt, ...counts, now });
		return found ? { ok: true } : fail(404, { message: GONE });
	} catch (e) {
		if (e instanceof WalkInputError) return fail(400, { message: e.message });
		throw e;
	}
}

/** Поле: id. */
export async function deleteWalkAction(form: FormData): Promise<Result> {
	const id = walkId(form);
	if (id === null || !(await deleteWalk(id))) return fail(404, { message: GONE });
	return { ok: true };
}
