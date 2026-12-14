// Що робити з формою запису після відповіді сервера. Чиста функція, щоб правило було під тестом.
import { placeInto, type Place } from '../walks/accidents';

type Result = { type: string; data?: unknown };
export type Outcome = {
	/** Повернути форму до типового стану: перемикач «вдома» вимкнути, лічильники 2 і 1. */
	reset: boolean;
	/** Який новий запис підсвітити. */
	fresh: 'walk' | 'accident' | null;
	notice: { text: string; error: boolean };
};

/**
 * wasHome: чи був увімкнений перемикач «вдома» в момент надсилання.
 * Після будь-якого успіху форма скидається, щоб наступний запис був прогулянкою;
 * після відмови чи збою лишається як була, щоб людина могла виправити й повторити.
 */
export function submitOutcome(wasHome: boolean, result: Result): Outcome {
	if (result.type === 'success') {
		const done = (result.data ?? {}) as { created?: boolean; time?: string; place?: Place };
		if (wasHome) {
			return done.created
				? { reset: true, fresh: 'accident', notice: { text: `Записано: ${placeInto(done.place ?? 'floor')} о ${done.time}`, error: false } }
				: { reset: true, fresh: null, notice: { text: 'Запис «вдома» вже зроблено хвилину тому.', error: true } };
		}
		return done.created
			? { reset: true, fresh: 'walk', notice: { text: `Записано о ${done.time}`, error: false } }
			: { reset: true, fresh: null, notice: { text: 'Прогулянку вже записано хвилину тому.', error: true } };
	}
	if (result.type === 'failure') {
		const message = (result.data as { message?: unknown } | undefined)?.message;
		return { reset: false, fresh: null, notice: { text: String(message ?? 'Не вдалося зберегти.'), error: true } };
	}
	return { reset: false, fresh: null, notice: { text: "Не вдалося зберегти. Перевірте з'єднання і натисніть ще раз.", error: true } };
}
