// Перевірка лічильників від користувача: спільна для прогулянок і домашніх записів.

/** Недопустимі значення від користувача; сторінка відповідає на це кодом 400. */
export class WalkInputError extends Error {}

export const MAX_COUNT = 9;

function count(value: unknown): number {
	const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d$/.test(value) ? +value : NaN;
	if (!Number.isInteger(n) || n < 0 || n > MAX_COUNT) throw new WalkInputError('Кількість має бути від 0 до 9.');
	return n;
}

export function validateCounts(pee: unknown, poo: unknown): { peeCount: number; pooCount: number } {
	return { peeCount: count(pee), pooCount: count(poo) };
}
