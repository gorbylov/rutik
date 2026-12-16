// Рекорди міні-гри: запити, які не ламають гру без мережі.

export type ScoreView = { name: string; best: number; me: boolean };
export type Scores = { rows: ScoreView[]; newBest?: boolean };

const isRow = (r: unknown): r is ScoreView => {
	const v = r as Partial<ScoreView> | null;
	return typeof v === 'object' && v !== null && typeof v.name === 'string' && typeof v.best === 'number' && typeof v.me === 'boolean';
};

/** null: мережа впала, відповідь не 200, відповідь перенаправлена (сесія скінчилась) або тіло не того вигляду. */
async function request(fetchFn: typeof fetch, init?: RequestInit): Promise<Scores | null> {
	try {
		const response = await fetchFn('/game/scores', init);
		if (response.redirected || response.status !== 200) return null;
		const data = (await response.json()) as { rows?: unknown; newBest?: unknown } | null;
		if (!data || !Array.isArray(data.rows) || !data.rows.every(isRow)) return null;
		return typeof data.newBest === 'boolean' ? { rows: data.rows, newBest: data.newBest } : { rows: data.rows };
	} catch {
		return null;
	}
}

export const loadScores = (fetchFn: typeof fetch): Promise<Scores | null> => request(fetchFn);

export const saveScore = (fetchFn: typeof fetch, score: number): Promise<Scores | null> =>
	request(fetchFn, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ score }) });
