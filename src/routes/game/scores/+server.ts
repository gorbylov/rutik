import { json } from '@sveltejs/kit';
import { parseScore, recordGame, scoreTable } from '#lib/server/game/repo.ts';
import type { RequestHandler } from './$types';

const noStore = { 'cache-control': 'no-store' };

/** Таблиця рекордів для людини `me`: лише ті, хто грав, кращі зверху. */
async function rowsFor(me: number) {
	return (await scoreTable()).map((r) => ({ name: r.name, best: r.best, me: r.userId === me }));
}

export const GET: RequestHandler = async ({ locals }) => json({ rows: await rowsFor(locals.user!.id) }, { headers: noStore });

export const POST: RequestHandler = async ({ locals, request }) => {
	const body: unknown = await request.json().catch(() => null);
	const score = parseScore(typeof body === 'object' && body !== null ? (body as { score?: unknown }).score : undefined);
	if (score === null) return json({ message: 'Невірний рахунок.' }, { status: 400, headers: noStore });
	const { newBest } = await recordGame(locals.user!.id, score, new Date());
	return json({ rows: await rowsFor(locals.user!.id), newBest }, { headers: noStore });
};
