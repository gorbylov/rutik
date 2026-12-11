import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { building } from '$app/env';
import { SESSION_COOKIE, checkSession, sessionCookieOptions } from '#lib/server/auth/session.ts';
import { config } from '#lib/server/config.ts';
import { migrate } from '#lib/server/db/index.ts';
import { startScheduler } from '#lib/server/scheduler.ts';

/** Старт сервера: перевірка налаштувань, міграції бази, розклад нагадувань. Під час збирання нічого з цього не потрібне. */
export const init: ServerInit = async () => {
	if (building) return;
	void config.settings; // хибні змінні середовища зупиняють запуск одразу, а не на першому запиті
	await migrate();
	startScheduler();
};

const isPublic = (path: string) => path === '/login' || path.startsWith('/login/') || path === '/denied';

export const handle: Handle = async ({ event, resolve }) => {
	const token = event.cookies.get(SESSION_COOKIE);
	const session = await checkSession(token);
	event.locals.user = session?.user ?? null;
	// Сесію подовжено в базі: cookie отримує той самий новий строк, інакше браузер викине її на 90-й день.
	if (token && session?.renewedUntil) event.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(session.renewedUntil));
	const path = event.url.pathname;
	if (!event.locals.user && !isPublic(path)) redirect(303, '/login');
	if (event.locals.user && path === '/login') redirect(303, '/');
	return resolve(event);
};
