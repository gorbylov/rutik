import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate as runMigrations } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { config } from '../config';
import * as schema from './schema';

const client = postgres(config.databaseUrl, { max: 5, onnotice: () => {} });

export const db = drizzle(client, { schema });

/** Застосовує міграції з теки drizzle/ (шлях від робочої теки процесу). */
export async function migrate(): Promise<void> {
	await runMigrations(db, { migrationsFolder: 'drizzle' });
}

export async function closeDb(): Promise<void> {
	await client.end();
}
