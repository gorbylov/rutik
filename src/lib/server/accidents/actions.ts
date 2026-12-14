// Спільні form actions зміни й видалення домашнього запису для головного екрана та історії.
import { fail, type ActionFailure } from '@sveltejs/kit';
import { parseLocalInput } from '../../walks/time';
import { config } from '../config';
import { WalkInputError } from '../walks/repo';
import { deleteAccident, updateAccident, validateAccident } from './repo';

type Result = { ok: true } | ActionFailure<{ message: string }>;

const GONE = 'Цього запису вже немає.';

function recordId(form: FormData): number | null {
	const raw = form.get('id');
	return typeof raw === 'string' && /^\d{1,9}$/.test(raw) ? +raw : null;
}

/** Поля: id, happenedAt (datetime-local у поясі застосунку), place, pee, poo. */
export async function editAccidentAction(form: FormData, now: Date): Promise<Result> {
	const id = recordId(form);
	if (id === null) return fail(404, { message: GONE });
	const raw = form.get('happenedAt');
	const happenedAt = typeof raw === 'string' ? parseLocalInput(raw, config.settings.tz) : null;
	if (!happenedAt) return fail(400, { message: 'Вкажіть дату й час.' });
	try {
		const input = validateAccident(form.get('place'), form.get('pee'), form.get('poo'));
		const found = await updateAccident(id, { happenedAt, ...input, now });
		return found ? { ok: true } : fail(404, { message: GONE });
	} catch (e) {
		if (e instanceof WalkInputError) return fail(400, { message: e.message });
		throw e;
	}
}

/** Поле: id. */
export async function deleteAccidentAction(form: FormData): Promise<Result> {
	const id = recordId(form);
	if (id === null || !(await deleteAccident(id))) return fail(404, { message: GONE });
	return { ok: true };
}
