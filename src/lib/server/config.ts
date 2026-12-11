import type { Settings } from '../walks/types';

export type Config = {
	settings: Settings;
	/** Пошта малими літерами → ім'я для показу або null. */
	allowed: Map<string, string | null>;
	googleClientId: string;
	googleClientSecret: string;
	slackWebhookUrl: string;
	databaseUrl: string;
	origin: string;
};

type Env = Record<string, string | undefined>;

function required(env: Env, key: string): string {
	const v = env[key]?.trim();
	if (!v) throw new Error(`Не задано змінну середовища ${key}`);
	return v;
}

function hhmm(value: string, key: string): number {
	const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
	if (!m || +m[1] > 23 || +m[2] > 59) throw new Error(`${key}: очікується час у форматі HH:MM, отримано "${value}"`);
	return +m[1] * 60 + +m[2];
}

function positiveInt(env: Env, key: string, fallback: number): number {
	const raw = env[key]?.trim();
	if (!raw) return fallback;
	if (!/^\d+$/.test(raw) || +raw < 1) throw new Error(`${key}: очікується додатне ціле число, отримано "${raw}"`);
	return +raw;
}

function slots(env: Env): [number, number, number] {
	const key = 'SLOT_DEFAULTS';
	const parts = (env[key]?.trim() || '08:00,14:00,20:00').split(',');
	if (parts.length !== 3) throw new Error(`${key}: очікується три значення часу через кому`);
	const [a, b, c] = parts.map((p) => hhmm(p, key));
	if (!(a < b && b < c)) throw new Error(`${key}: слоти мають іти за зростанням`);
	return [a, b, c];
}

function quiet(env: Env): Settings['quiet'] {
	const key = 'QUIET_HOURS';
	const parts = (env[key]?.trim() || '22:00-07:00').split('-');
	if (parts.length !== 2) throw new Error(`${key}: очікується проміжок HH:MM-HH:MM`);
	return { startMin: hhmm(parts[0], key), endMin: hhmm(parts[1], key) };
}

function allowedEmails(env: Env): Map<string, string | null> {
	const key = 'ALLOWED_EMAILS';
	const map = new Map<string, string | null>();
	for (const item of required(env, key).split(',')) {
		const [email, ...rest] = item.split('=');
		const address = email.trim().toLowerCase();
		if (!address) continue;
		if (!address.includes('@')) throw new Error(`${key}: "${address}" не схоже на адресу пошти`);
		map.set(address, rest.join('=').trim() || null);
	}
	if (map.size === 0) throw new Error(`${key}: не знайдено жодної адреси`);
	return map;
}

export function parseConfig(env: Env): Config {
	return {
		settings: {
			tz: env.TZ?.trim() || 'Europe/Kyiv',
			slotDefaults: slots(env),
			graceMin: positiveInt(env, 'REMINDER_GRACE_MIN', 30),
			shiftMin: positiveInt(env, 'MISSED_BUSINESS_SHIFT_MIN', 60),
			maxIntervalMin: positiveInt(env, 'MAX_WALK_INTERVAL_MIN', 480),
			quiet: quiet(env)
		},
		allowed: allowedEmails(env),
		googleClientId: required(env, 'GOOGLE_CLIENT_ID'),
		googleClientSecret: required(env, 'GOOGLE_CLIENT_SECRET'),
		slackWebhookUrl: required(env, 'SLACK_WEBHOOK_URL'),
		databaseUrl: required(env, 'DATABASE_URL'),
		origin: required(env, 'ORIGIN').replace(/\/+$/, '')
	};
}

let cached: Config | undefined;

/** Конфігурація з process.env; розбирається при першому зверненні. */
export const config: Config = new Proxy({} as Config, {
	get(_target, prop) {
		cached ??= parseConfig(process.env);
		return cached[prop as keyof Config];
	}
});
