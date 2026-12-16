import { expect, test, vi } from 'vitest';
import { loadScores, saveScore } from './scores';

const ok = (body: unknown) => async () => new Response(JSON.stringify(body));

test('loadScores and saveScore return the parsed table', async () => {
	const body = { rows: [{ name: 'Юрій', best: 12, me: true }], newBest: true };
	expect(await loadScores(ok({ rows: body.rows }) as never)).toEqual({ rows: body.rows });
	const fetchFn = vi.fn(ok(body));
	expect(await saveScore(fetchFn as never, 12)).toEqual(body);
	expect(fetchFn).toHaveBeenCalledWith('/game/scores', expect.objectContaining({ method: 'POST', body: '{"score":12}' }));
});

test.each([
	['network error', async () => { throw new TypeError('failed'); }],
	['server error', async () => new Response('x', { status: 500 })],
	['redirected to login', async () => Object.defineProperty(new Response('{"rows":[]}', { status: 200 }), 'redirected', { value: true })],
	['not json', async () => new Response('<html>')],
	['wrong shape', async () => new Response('{"rows":"no"}')]
])('%s gives null instead of throwing', async (_name, fetchFn) => {
	expect(await saveScore(fetchFn as never, 5)).toBeNull();
	expect(await loadScores(fetchFn as never)).toBeNull();
});
