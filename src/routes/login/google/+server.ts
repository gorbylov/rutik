import { redirect } from '@sveltejs/kit';
import { generateCodeVerifier, generateState } from 'arctic';
import { googleClient } from '#lib/server/auth/google.ts';
import { config } from '#lib/server/config.ts';
import type { RequestHandler } from './$types';

const STATE_COOKIE = 'rutik_oauth_state';
const VERIFIER_COOKIE = 'rutik_oauth_verifier';

/** Початок стандартного потоку OAuth: редирект на сторінку Google. */
export const GET: RequestHandler = ({ cookies }) => {
	const state = generateState();
	const verifier = generateCodeVerifier();
	const options = { path: '/', httpOnly: true, secure: config.origin.startsWith('https'), sameSite: 'lax', maxAge: 600 } as const;
	cookies.set(STATE_COOKIE, state, options);
	cookies.set(VERIFIER_COOKIE, verifier, options);
	const url = googleClient().createAuthorizationURL(state, verifier, ['openid', 'email', 'profile']);
	url.searchParams.set('prompt', 'select_account');
	redirect(302, url, { external: ['https://accounts.google.com'] });
};
