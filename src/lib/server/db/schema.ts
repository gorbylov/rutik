import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, jsonb, pgTable, primaryKey, serial, smallint, text, timestamp, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import type { Rec } from '../../health/types';
import type { Exit } from '../../training/types';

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

/** «Сталося вдома». Окрема таблиця: прогноз, нагадування й «N з 3» читають лише walks. */
export const homeAccidents = pgTable(
	'home_accidents',
	{
		id: serial('id').primaryKey(),
		happenedAt: ts('happened_at').notNull(),
		userId: integer('user_id').notNull().references(() => users.id),
		place: text('place').notNull(),
		peeCount: smallint('pee_count').notNull(),
		pooCount: smallint('poo_count').notNull(),
		createdAt: ts('created_at').notNull(),
		updatedAt: ts('updated_at').notNull()
	},
	(t) => [
		index('home_accidents_happened_at_idx').on(t.happenedAt),
		check('home_accidents_place', sql`${t.place} in ('floor', 'sofa', 'bed')`),
		check('home_accidents_pee_count_range', sql`${t.peeCount} between 0 and 9`),
		check('home_accidents_poo_count_range', sql`${t.pooCount} between 0 and 9`),
		check('home_accidents_not_empty', sql`${t.peeCount} + ${t.pooCount} >= 1`)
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

export const gameScores = pgTable(
	'game_scores',
	{
		userId: integer('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
		best: smallint('best').notNull(),
		bestAt: ts('best_at').notNull(),
		games: integer('games').notNull()
	},
	(t) => [check('game_scores_best_range', sql`${t.best} between 0 and 9999`)]
);

export const walkSchedule = pgTable(
	'walk_schedule',
	{
		weekday: smallint('weekday').notNull(),
		slot: smallint('slot').notNull(),
		userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' })
	},
	(t) => [
		primaryKey({ columns: [t.weekday, t.slot] }),
		check('walk_schedule_weekday_range', sql`${t.weekday} between 0 and 6`),
		check('walk_schedule_slot_range', sql`${t.slot} between 0 and 2`)
	]
);

/** Стан тренування «Сам удома»: один рядок (id = 1). */
export const trainingState = pgTable(
	'training_state',
	{
		id: smallint('id').primaryKey(),
		stage: smallint('stage').notNull().default(0),
		goalSec: integer('goal_sec').notNull().default(14400),
		cut: boolean('cut').notNull().default(false),
		stageSince: ts('stage_since').notNull()
	},
	(t) => [
		check('training_state_singleton', sql`${t.id} = 1`),
		check('training_state_stage_range', sql`${t.stage} between 0 and 7`),
		check('training_state_goal_range', sql`${t.goalSec} between 3600 and 28800`)
	]
);

export const trainingSessions = pgTable(
	'training_sessions',
	{
		id: serial('id').primaryKey(),
		clientId: uuid('client_id').notNull().unique(),
		stage: smallint('stage').notNull(),
		userId: integer('user_id').notNull().references(() => users.id),
		startedAt: ts('started_at').notNull(),
		endedAt: ts('ended_at').notNull(),
		exits: jsonb('exits').$type<Exit[]>().notNull()
	},
	(t) => [
		index('training_sessions_started_at_idx').on(t.startedAt),
		check('training_sessions_stage_range', sql`${t.stage} between 0 and 7`)
	]
);

export const trainingChecks = pgTable(
	'training_checks',
	{
		stage: smallint('stage').notNull(),
		item: smallint('item').notNull()
	},
	(t) => [primaryKey({ columns: [t.stage, t.item] })]
);

export const trainingCues = pgTable(
	'training_cues',
	{
		localDate: date('local_date', { mode: 'string' }).primaryKey(),
		ok: integer('ok').notNull(),
		total: integer('total').notNull()
	},
	(t) => [check('training_cues_ok_le_total', sql`${t.ok} <= ${t.total}`)]
);

/** Серії таблеток і вакцин. Дати й години місцеві, без поясу. */
export const healthItems = pgTable(
	'health_items',
	{
		id: serial('id').primaryKey(),
		kind: text('kind').$type<'pill' | 'vaccine'>().notNull(),
		title: text('title').notNull(),
		note: text('note').notNull(),
		startDate: date('start_date', { mode: 'string' }).notNull(),
		times: jsonb('times').$type<string[]>().notNull(),
		/** null — без повторення. */
		rec: jsonb('rec').$type<Rec>(),
		notify: jsonb('notify').$type<number[]>().notNull(),
		activeFrom: date('active_from', { mode: 'string' }),
		/** Місцевий 'YYYY-MM-DDTHH:MM'. */
		continuedAt: text('continued_at'),
		/** Серія, що продовжує цю. Видалена посилання прибирає, а закритою стару лишає continued_at. */
		continuedBy: integer('continued_by').references((): AnyPgColumn => healthItems.id, { onDelete: 'set null' }),
		createdAt: ts('created_at').notNull(),
		updatedAt: ts('updated_at').notNull()
	},
	(t) => [check('health_items_kind', sql`${t.kind} in ('pill', 'vaccine')`)]
);

const healthItemId = () => integer('item_id').notNull().references(() => healthItems.id, { onDelete: 'cascade' });

export const healthOverrides = pgTable(
	'health_overrides',
	{
		itemId: healthItemId(),
		keyDate: date('key_date', { mode: 'string' }).notNull(),
		keyIdx: smallint('key_idx').notNull(),
		cancelled: boolean('cancelled').notNull(),
		date: date('date', { mode: 'string' }).notNull(),
		time: text('time'),
		title: text('title').notNull(),
		booked: boolean('booked').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.itemId, t.keyDate, t.keyIdx] }),
		check('health_overrides_key_idx_range', sql`${t.keyIdx} between 0 and 3`)
	]
);

export const healthDoses = pgTable(
	'health_doses',
	{
		itemId: healthItemId(),
		keyDate: date('key_date', { mode: 'string' }).notNull(),
		keyIdx: smallint('key_idx').notNull(),
		givenDate: date('given_date', { mode: 'string' }).notNull(),
		userId: integer('user_id').notNull().references(() => users.id),
		note: text('note').notNull(),
		createdAt: ts('created_at').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.itemId, t.keyDate, t.keyIdx] }),
		check('health_doses_key_idx_range', sql`${t.keyIdx} between 0 and 3`)
	]
);

export const healthRemindersSent = pgTable(
	'health_reminders_sent',
	{
		itemId: healthItemId(),
		keyDate: date('key_date', { mode: 'string' }).notNull(),
		keyIdx: smallint('key_idx').notNull(),
		/** Місцевий час події 'YYYY-MM-DDTHH:MM': перенесена подія нагадає знову. */
		dueAt: text('due_at').notNull(),
		reminder: text('reminder').notNull(),
		sentAt: ts('sent_at').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.itemId, t.keyDate, t.keyIdx, t.dueAt, t.reminder] }),
		check('health_reminders_sent_key_idx_range', sql`${t.keyIdx} between 0 and 3`)
	]
);
