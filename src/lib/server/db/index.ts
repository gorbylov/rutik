import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate as runMigrations } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { config } from '../config';
import * as schema from './schema';

type Db = PostgresJsDatabase<typeof schema>;

let client: postgres.Sql | undefined;
let instance: Db | undefined;

// Підключення створюється за першим зверненням: під час збирання застосунку змінних середовища ще немає.
function connect(): Db {
	if (!instance) {
		client = postgres(config.databaseUrl, { max: 5, onnotice: () => {} });
		instance = drizzle(client, { schema });
	}
	return instance;
}

export const db: Db = new Proxy({} as Db, {
	get(_target, prop) {
		const real = connect();
		const value = Reflect.get(real, prop, real);
		return typeof value === 'function' ? value.bind(real) : value;
	}
});

/** Застосовує міграції з теки drizzle/ (шлях від робочої теки процесу). */
export async function migrate(): Promise<void> {
	await runMigrations(connect(), { migrationsFolder: 'drizzle' });
}

export async function closeDb(): Promise<void> {
	await client?.end();
	client = undefined;
	instance = undefined;
}
