import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { db } from '../db';
import { sessions } from '../db/schema';
import { createSession, deleteSession, validateSession, checkSession } from './session';

let userId: number;
beforeEach(async () => {
	await resetDb();
	userId = await addUser('yuriy@example.com', 'Юрій');
});

test('create then validate returns the user; raw token is not stored', async () => {
	const { token } = await createSession(userId);
	expect(await validateSession(token)).toMatchObject({ id: userId, email: 'yuriy@example.com', displayName: 'Юрій', pictureUrl: null });
	const rows = await db.select().from(sessions);
	expect(rows[0].id).not.toBe(token);
	expect(rows[0].id).toHaveLength(64);
});

test.each([undefined, '', 'garbage', 'a'.repeat(500)])('bad token %j is null, not an error', async (t) => {
	expect(await validateSession(t)).toBeNull();
});

test('expired session is null and removed', async () => {
	const { token } = await createSession(userId, new Date('2026-01-01T00:00:00Z'));
	expect(await validateSession(token, new Date('2026-04-02T00:00:00Z'))).toBeNull();
	expect(await db.select().from(sessions)).toHaveLength(0);
});

test('session is extended when under 60 days remain', async () => {
	const { token, expiresAt } = await createSession(userId, new Date('2026-01-01T00:00:00Z'));
	expect(expiresAt).toEqual(new Date('2026-04-01T00:00:00Z'));
	await validateSession(token, new Date('2026-01-20T00:00:00Z'));
	expect((await db.select().from(sessions))[0].expiresAt).toEqual(new Date('2026-04-01T00:00:00Z'));
	await validateSession(token, new Date('2026-02-15T00:00:00Z'));
	expect((await db.select().from(sessions))[0].expiresAt).toEqual(new Date('2026-05-16T00:00:00Z'));
});

test('deleteSession logs out', async () => {
	const { token } = await createSession(userId);
	await deleteSession(token);
	expect(await validateSession(token)).toBeNull();
});

test('a session of an email removed from ALLOWED_EMAILS stops working and is deleted', async () => {
	const goneId = await addUser('gone@example.com', 'Колишній');
	const { token } = await createSession(goneId);
	await createSession(goneId);
	expect(await validateSession(token)).toBeNull();
	expect(await db.select().from(sessions)).toHaveLength(0);
});

test('checkSession reports the new expiry only when it extends the session', async () => {
	const now = new Date('2026-12-11T10:00:00Z');
	const { token } = await createSession(userId, now);
	expect(await checkSession(token, now)).toMatchObject({ user: { id: userId }, renewedUntil: null });
	const later = new Date(now.getTime() + 40 * 86_400_000);
	expect(await checkSession(token, later)).toMatchObject({ renewedUntil: new Date(later.getTime() + 90 * 86_400_000) });
	expect(await checkSession('nope', now)).toBeNull();
});
