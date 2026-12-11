import { Google } from 'arctic';
import { config } from '../config';
import { db } from '../db';
import { users } from '../db/schema';

export type GoogleClaims = { sub: string; email?: string; email_verified?: boolean; given_name?: string; picture?: string };

export type AccessDecision =
	| { ok: true; email: string; displayName: string; pictureUrl: string | null }
	| { ok: false };

/** Доступ мають лише підтверджені пошти зі списку ALLOWED_EMAILS. */
export function decideAccess(claims: GoogleClaims, allowed: Map<string, string | null>): AccessDecision {
	const email = claims.email?.trim().toLowerCase();
	if (!email || claims.email_verified !== true || !allowed.has(email)) return { ok: false };
	const displayName = allowed.get(email) || claims.given_name?.trim() || email.split('@')[0];
	return { ok: true, email, displayName, pictureUrl: claims.picture || null };
}

export async function upsertUser(a: {
	email: string; googleSub: string; displayName: string; pictureUrl: string | null;
}): Promise<number> {
	const [row] = await db
		.insert(users)
		.values(a)
		.onConflictDoUpdate({
			target: users.email,
			set: { googleSub: a.googleSub, displayName: a.displayName, pictureUrl: a.pictureUrl }
		})
		.returning({ id: users.id });
	return row.id;
}

export const GOOGLE_CALLBACK_PATH = '/login/google/callback';

export function googleClient(): Google {
	return new Google(config.googleClientId, config.googleClientSecret, config.origin + GOOGLE_CALLBACK_PATH);
}
