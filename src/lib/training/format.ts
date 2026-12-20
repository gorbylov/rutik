/** Тривалість словами: '45 с', '1 хв 5 с', '10 хв', '1 год 30 хв'. */
export function fmtDuration(sec: number): string {
	const s = Math.round(sec);
	if (s < 60) return `${s} с`;
	if (s < 3600) return s % 60 ? `${Math.floor(s / 60)} хв ${s % 60} с` : `${s / 60} хв`;
	const m = Math.round(s / 60);
	return m % 60 ? `${Math.floor(m / 60)} год ${m % 60} хв` : `${m / 60} год`;
}

/** Таймер: '0:07', '12:40'. */
export function fmtClock(sec: number): string {
	return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
}

/** Округлення за специфікацією: <60 → до 5 с (мінімум 5); <600 → до 10 с; далі до хвилини. */
export function snapDuration(sec: number): number {
	if (sec < 60) return Math.max(5, Math.round(sec / 5) * 5);
	if (sec < 600) return Math.round(sec / 10) * 10;
	return Math.round(sec / 60) * 60;
}
