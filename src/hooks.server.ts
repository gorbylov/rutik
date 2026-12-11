import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { SESSION_COOKIE, validateSession } from '#lib/server/auth/session.ts';

const isPublic = (path: string) => path === '/login' || path.startsWith('/login/') || path === '/denied';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.user = await validateSession(event.cookies.get(SESSION_COOKIE));
	const path = event.url.pathname;
	if (!event.locals.user && !isPublic(path)) redirect(303, '/login');
	if (event.locals.user && path === '/login') redirect(303, '/');
	return resolve(event);
};
