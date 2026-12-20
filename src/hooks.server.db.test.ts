import { isRedirect } from '@sveltejs/kit';
import { beforeEach, expect, test, vi } from 'vitest';
import { addUser, resetDb } from '../test/db';
import { handle } from './hooks.server';
import { SESSION_COOKIE, createSession } from './lib/server/auth/session';

beforeEach(resetDb);

function run(path: string, token?: string, method = 'GET') {
	const set = vi.fn();
	const event = {
		url: new URL(`http://localhost${path}`),
		request: new Request(`http://localhost${path}`, { method }),
		cookies: { get: (name: string) => (name === SESSION_COOKIE ? token : undefined), set },
		locals: {} as { user: unknown }
	};
	const resolve = vi.fn(async () => new Response('ok'));
	const result = Promise.resolve(handle({ event, resolve } as never)).then(
		() => 'resolved' as const,
		(e) => { if (isRedirect(e)) return e.location; throw e; }
	);
	return { result, set, event };
}

test.each([
	['/', 'GET'], ['/history', 'GET'], ['/schedule', 'GET'], ['/schedule?/set', 'POST'], ['/logout', 'POST'], ['/?/walk', 'POST'], ['/?/delete', 'POST'], ['/alone', 'GET'], ['/alone/session?/save', 'POST'], ['/alone/stages?/stage', 'POST'], ['/alone/sessions?/delete', 'POST'], ['/game/scores', 'GET'], ['/game/scores', 'POST'], ['/anything/else', 'GET']
])('%s %s without a session goes to /login', async (path, method) => {
	expect(await run(path, undefined, method).result).toBe('/login');
	expect(await run(path, 'garbage', method).result).toBe('/login');
});

test('an expired session goes to /login', async () => {
	const userId = await addUser('yuriy@example.com', 'Юрій');
	const { token } = await createSession(userId, new Date(Date.now() - 91 * 86_400_000));
	expect(await run('/', token).result).toBe('/login');
});

test.each(['/login', '/login/google', '/login/google/callback', '/denied'])('%s is open without a session', async (path) => {
	expect(await run(path).result).toBe('resolved');
});

test('with a session: pages resolve, /login goes home, locals.user is set', async () => {
	const userId = await addUser('yuriy@example.com', 'Юрій');
	const { token } = await createSession(userId);
	const home = run('/', token);
	expect(await home.result).toBe('resolved');
	expect(home.event.locals.user).toMatchObject({ id: userId, displayName: 'Юрій' });
	expect(home.set).not.toHaveBeenCalled();
	expect(await run('/login', token).result).toBe('/');
});

test('a session with under 60 days left gets its cookie re-set for 90 more days', async () => {
	const userId = await addUser('yuriy@example.com', 'Юрій');
	const { token } = await createSession(userId, new Date(Date.now() - 40 * 86_400_000));
	const { result, set } = run('/', token);
	expect(await result).toBe('resolved');
	expect(set).toHaveBeenCalledTimes(1);
	const [name, value, options] = set.mock.calls[0];
	expect([name, value]).toEqual([SESSION_COOKIE, token]);
	expect(options).toMatchObject({ path: '/', httpOnly: true, sameSite: 'lax' });
	expect(options.expires.getTime() - Date.now()).toBeGreaterThan(89 * 86_400_000);
});
