import { isRedirect, redirect } from '@sveltejs/kit';
import { decodeIdToken } from 'arctic';
import { decideAccess, googleClient, upsertUser, type GoogleClaims } from '#lib/server/auth/google.ts';
import { SESSION_COOKIE, createSession } from '#lib/server/auth/session.ts';
import { config } from '#lib/server/config.ts';
import type { RequestHandler } from './$types';

const STATE_COOKIE = 'rutik_oauth_state';
const VERIFIER_COOKIE = 'rutik_oauth_verifier';

/** Повернення від Google: обмін коду, перевірка доступу, сесія. */
export const GET: RequestHandler = async ({ url, cookies }) => {
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const savedState = cookies.get(STATE_COOKIE);
	const verifier = cookies.get(VERIFIER_COOKIE);
	cookies.delete(STATE_COOKIE, { path: '/' });
	cookies.delete(VERIFIER_COOKIE, { path: '/' });
	if (!code || !state || !savedState || !verifier || state !== savedState) redirect(303, '/login');

	try {
		const tokens = await googleClient().validateAuthorizationCode(code, verifier);
		const claims = decodeIdToken(tokens.idToken()) as GoogleClaims;
		const access = decideAccess(claims, config.allowed);
		if (!access.ok) redirect(303, '/denied');

		const userId = await upsertUser({
			email: access.email, googleSub: claims.sub, displayName: access.displayName, pictureUrl: access.pictureUrl
		});
		const session = await createSession(userId);
		cookies.set(SESSION_COOKIE, session.token, {
			path: '/', httpOnly: true, secure: config.origin.startsWith('https'), sameSite: 'lax', expires: session.expiresAt
		});
	} catch (e) {
		if (isRedirect(e)) throw e;
		console.error('Вхід через Google не вдався:', e instanceof Error ? e.name : 'невідома помилка');
		redirect(303, '/login');
	}
	redirect(303, '/');
};
