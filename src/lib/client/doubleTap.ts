// Детектор подвійного дотику: чиста логіка без DOM, щоб її можна було тестувати з фальшивим часом.

/**
 * Повертає функцію, яку викликають на кожен дотик із поточним часом у мс.
 * Вона повертає `true` на другому дотику пари, якщо між ними менше `windowMs`.
 * Після спрацювання пара скидається: третій швидкий дотик починає нову пару.
 */
export function doubleTap(windowMs = 350): (now: number) => boolean {
	let last: number | undefined;
	return (now) => {
		if (last !== undefined && now - last < windowMs) {
			last = undefined;
			return true;
		}
		last = now;
		return false;
	};
}
