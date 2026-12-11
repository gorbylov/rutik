import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { config } from '../config';
import { db } from '../db';
import { sessions, users } from '../db/schema';

export const SESSION_COOKIE = 'rutik_session';

const DAY = 24 * 60 * 60 * 1000;
const LIFETIME = 90 * DAY;
const EXTEND_WHEN_LEFT = 60 * DAY;

export type SessionUser = { id: number; email: string; displayName: string; pictureUrl: string | null };

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createSession(userId: number, now = new Date()): Promise<{ token: string; expiresAt: Date }> {
	const token = randomBytes(32).toString('base64url');
	const expiresAt = new Date(now.getTime() + LIFETIME);
	await db.insert(sessions).values({ id: hash(token), userId, expiresAt });
	return { token, expiresAt };
}

/** Користувач сесії або null. Подовжує сесію до 90 днів, коли лишилося менше 60. */
export async function validateSession(token: string | undefined, now = new Date()): Promise<SessionUser | null> {
	if (!token || token.length > 200) return null;
	const id = hash(token);
	const [row] = await db
		.select({
			expiresAt: sessions.expiresAt,
			id: users.id, email: users.email, displayName: users.displayName, pictureUrl: users.pictureUrl
		})
		.from(sessions)
		.innerJoin(users, eq(users.id, sessions.userId))
		.where(eq(sessions.id, id));
	if (!row) return null;
	if (row.expiresAt <= now) {
		await db.delete(sessions).where(eq(sessions.id, id));
		return null;
	}
	// Пошту прибрали з ALLOWED_EMAILS: усі сесії цієї людини перестають діяти одразу.
	if (!config.allowed.has(row.email.toLowerCase())) {
		await db.delete(sessions).where(eq(sessions.userId, row.id));
		return null;
	}
	if (row.expiresAt.getTime() - now.getTime() < EXTEND_WHEN_LEFT) {
		await db.update(sessions).set({ expiresAt: new Date(now.getTime() + LIFETIME) }).where(eq(sessions.id, id));
	}
	return { id: row.id, email: row.email, displayName: row.displayName, pictureUrl: row.pictureUrl };
}

export async function deleteSession(token: string): Promise<void> {
	await db.delete(sessions).where(eq(sessions.id, hash(token)));
}
