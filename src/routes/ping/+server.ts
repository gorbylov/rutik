import type { RequestHandler } from './$types';

/** Перевірка зв'язку для фонового оновлення. Без сесії сюди не доходить: hooks перенаправляє на /login. */
export const GET: RequestHandler = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
