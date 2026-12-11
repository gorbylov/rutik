import { expect, test } from 'vitest';
import { parseConfig } from './config';

const base = {
	GOOGLE_CLIENT_ID: 'id',
	GOOGLE_CLIENT_SECRET: 's',
	SLACK_WEBHOOK_URL: 'https://hooks.example/x',
	DATABASE_URL: 'postgres://x',
	ORIGIN: 'https://rutik.example',
	ALLOWED_EMAILS: 'A@x.com=Юрій, b@x.com'
};

test('defaults', () => {
	const c = parseConfig(base);
	expect(c.settings).toEqual({
		tz: 'Europe/Kyiv',
		slotDefaults: [480, 840, 1200],
		graceMin: 30,
		shiftMin: 60,
		maxIntervalMin: 480,
		quiet: { startMin: 1320, endMin: 420 }
	});
});

test('allowed emails are lowercased, name optional', () => {
	const c = parseConfig(base);
	expect(c.allowed.get('a@x.com')).toBe('Юрій');
	expect(c.allowed.get('b@x.com')).toBeNull();
});

test('overrides', () => {
	const c = parseConfig({
		...base,
		SLOT_DEFAULTS: '07:30,13:00,21:15',
		MAX_WALK_INTERVAL_MIN: '360',
		QUIET_HOURS: '23:00-06:30'
	});
	expect(c.settings.slotDefaults).toEqual([450, 780, 1275]);
	expect(c.settings.maxIntervalMin).toBe(360);
	expect(c.settings.quiet).toEqual({ startMin: 1380, endMin: 390 });
});

test.each(['GOOGLE_CLIENT_ID', 'ALLOWED_EMAILS', 'DATABASE_URL'])('missing %s throws naming it', (k) => {
	expect(() => parseConfig({ ...base, [k]: undefined })).toThrow(k);
});

test.each([
	['SLOT_DEFAULTS', '14:00,08:00,20:00'],
	['SLOT_DEFAULTS', '8,14'],
	['REMINDER_GRACE_MIN', 'abc'],
	['MAX_WALK_INTERVAL_MIN', '0']
])('invalid %s=%s throws naming it', (k, v) => {
	expect(() => parseConfig({ ...base, [k]: v })).toThrow(k);
});
