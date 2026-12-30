import { sql } from 'drizzle-orm';
import { db, migrate } from '../src/lib/server/db';
import { users } from '../src/lib/server/db/schema';

let migrated = false;

/** Чиста тестова база: міграції один раз на процес, потім очищення всіх таблиць. */
export async function resetDb(): Promise<void> {
	if (!migrated) {
		await migrate();
		migrated = true;
	}
	await db.execute(sql`TRUNCATE users, sessions, walks, home_accidents, reminders_sent, game_scores, walk_schedule, training_state, training_sessions, training_checks, training_cues, health_items, health_overrides, health_doses, health_reminders_sent RESTART IDENTITY CASCADE`);
}

export async function addUser(email: string, displayName: string): Promise<number> {
	const [row] = await db.insert(users).values({ email, googleSub: `sub-${email}`, displayName }).returning({ id: users.id });
	return row.id;
}
