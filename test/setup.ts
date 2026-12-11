// Середовище для тестів: окрема база rutik_test і заглушки замість справжніх ключів.
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST ?? 'postgres://rutik:rutik@localhost:54329/rutik_test';
process.env.GOOGLE_CLIENT_ID = 'test-client-id';
process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
process.env.ALLOWED_EMAILS = 'yuriy@example.com=Юрій,olena@example.com=Олена';
process.env.SLACK_WEBHOOK_URL = 'https://hooks.invalid/test';
process.env.ORIGIN = 'http://localhost:5173';
for (const key of ['SLOT_DEFAULTS', 'REMINDER_GRACE_MIN', 'QUIET_HOURS', 'MISSED_BUSINESS_SHIFT_MIN', 'MAX_WALK_INTERVAL_MIN']) {
	delete process.env[key];
}
process.env.TZ = 'Europe/Kyiv';
