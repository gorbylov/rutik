import { sql } from 'drizzle-orm';
import { check, date, index, integer, pgTable, primaryKey, serial, smallint, text, timestamp } from 'drizzle-orm/pg-core';

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const users = pgTable('users', {
	id: serial('id').primaryKey(),
	email: text('email').notNull().unique(),
	googleSub: text('google_sub').notNull(),
	displayName: text('display_name').notNull(),
	pictureUrl: text('picture_url'),
	createdAt: ts('created_at').notNull().defaultNow()
});

export const sessions = pgTable('sessions', {
	/** sha256 токена в hex; сам токен у базі не зберігається. */
	id: text('id').primaryKey(),
	userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
	expiresAt: ts('expires_at').notNull()
});

export const walks = pgTable(
	'walks',
	{
		id: serial('id').primaryKey(),
		walkedAt: ts('walked_at').notNull(),
		userId: integer('user_id').notNull().references(() => users.id),
		peeCount: smallint('pee_count').notNull(),
		pooCount: smallint('poo_count').notNull(),
		createdAt: ts('created_at').notNull(),
		updatedAt: ts('updated_at').notNull()
	},
	(t) => [
		index('walks_walked_at_idx').on(t.walkedAt),
		check('walks_pee_count_range', sql`${t.peeCount} between 0 and 9`),
		check('walks_poo_count_range', sql`${t.pooCount} between 0 and 9`)
	]
);

export const remindersSent = pgTable(
	'reminders_sent',
	{
		localDate: date('local_date', { mode: 'string' }).notNull(),
		slot: text('slot').notNull(),
		sentAt: ts('sent_at').notNull()
	},
	(t) => [primaryKey({ columns: [t.localDate, t.slot] })]
);
