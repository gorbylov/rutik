import { isRedirect } from '@sveltejs/kit';
import { beforeEach, expect, test, vi } from 'vitest';
import { resetDb } from '../../../../../test/db';
import { db } from '../../../../lib/server/db';
import { sessions, users } from '../../../../lib/server/db/schema';
import { GET } from './+server';

const validateAuthorizationCode = vi.fn();
vi.mock('../../../../lib/server/auth/google', async (original) => ({
	...(await original<typeof import('../../../../lib/server/auth/google')>()),
	googleClient: () => ({ validateAuthorizationCode })
}));

beforeEach(async () => {
	await resetDb();
	validateAuthorizationCode.mockReset();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

const idToken = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`;

async function callback(query: string, jar: Record<string, string>) {
	const set = vi.fn();
	const cookies = { get: (n: string) => jar[n], set, delete: vi.fn() };
	const to = await Promise.resolve(GET({ url: new URL(`http://localhost/login/google/callback${query}`), cookies } as never)).then(
		() => 'no redirect',
		(e) => { if (isRedirect(e)) return e.location; throw e; }
	);
	return { to, set, cookies };
}

const jar = { rutik_oauth_state: 'st', rutik_oauth_verifier: 'ver' };

test.each([
	['?code=c&state=other', jar],
	['?code=c', jar],
	['?state=st', jar],
	['?code=c&state=st', {}],
	['?code=c&state=st', { rutik_oauth_state: 'st' }],
	['?error=access_denied&state=st', jar]
])('%s with cookies %j → /login, Google not called, no session', async (query, cookies) => {
	const r = await callback(query, cookies);
	expect(r.to).toBe('/login');
	expect(validateAuthorizationCode).not.toHaveBeenCalled();
	expect(r.set).not.toHaveBeenCalled();
	expect(await db.select().from(sessions)).toHaveLength(0);
});

test('a failed code exchange → /login without a session', async () => {
	validateAuthorizationCode.mockRejectedValue(new Error('invalid_grant'));
	expect((await callback('?code=c&state=st', jar)).to).toBe('/login');
	expect(await db.select().from(sessions)).toHaveLength(0);
});

test.each([
	[{ sub: 's', email: 'stranger@example.com', email_verified: true, name: 'X' }],
	[{ sub: 's', email: 'yuriy@example.com', email_verified: false, name: 'X' }]
])('claims %j → /denied, no user, no session', async (claims) => {
	validateAuthorizationCode.mockResolvedValue({ idToken: () => idToken(claims) });
	const r = await callback('?code=c&state=st', jar);
	expect(r.to).toBe('/denied');
	expect(r.set).not.toHaveBeenCalled();
	expect(await db.select().from(users)).toHaveLength(0);
});

test('an allowed verified email → session cookie and /', async () => {
	validateAuthorizationCode.mockResolvedValue({ idToken: () => idToken({ sub: 's1', email: 'Yuriy@Example.com', email_verified: true, name: 'Y' }) });
	const r = await callback('?code=c&state=st', jar);
	expect(r.to).toBe('/');
	expect(validateAuthorizationCode).toHaveBeenCalledWith('c', 'ver');
	expect(r.set).toHaveBeenCalledTimes(1);
	expect(r.set.mock.calls[0][0]).toBe('rutik_session');
	expect(r.set.mock.calls[0][2]).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });
	expect(await db.select().from(sessions)).toHaveLength(1);
	expect(r.cookies.delete).toHaveBeenCalledTimes(2);
});
