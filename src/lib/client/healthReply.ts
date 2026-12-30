// Відповідь дії «Здоров'я» → що показати людині. Чиста функція, щоб тексти й розбір були під тестом.
import type { SubmitFunction } from '$app/forms';

export type ShiftOffer = { planned: string; shifted: string };
export type HealthDone = { ok: true; undoId: string | null; shift: ShiftOffer | null };
/** stale — графік тим часом змінився, дані на екрані треба оновити. */
export type HealthReply = HealthDone | { ok: false; message: string; stale: boolean };

const NOT_SAVED = 'Не вдалося зберегти. Перевірте з’єднання і натисніть ще раз.';

export function healthReply(result: { type: string; status?: number; data?: unknown }): HealthReply {
	const data = (result.data ?? {}) as { undoId?: string; shift?: ShiftOffer | null; message?: string };
	if (result.type === 'success') return { ok: true, undoId: data.undoId ?? null, shift: data.shift ?? null };
	return { ok: false, message: (result.type === 'failure' && data.message) || NOT_SAVED, stale: result.type === 'failure' && result.status === 409 };
}

/**
 * Надсилання форми зі шторки. done отримує here: чи шторка, з якої надіслали, ще відкрита;
 * failed — якщо сервер відмовив, а шторка відкрита.
 */
export type Send = (done: (reply: HealthDone, here: boolean) => void, failed?: () => void) => SubmitFunction;
