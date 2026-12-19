import { beforeEach, expect, test, vi } from 'vitest';
import { addUser, resetDb } from '../../../test/db';
import { k } from '../walks/testkit';
import { reminderTick } from './scheduler';
import { sendSlack } from './slack';
import { scheduleOwner, setScheduleCell } from './schedule/repo';
import { createWalk } from './walks/repo';

vi.mock('./slack', () => ({ sendSlack: vi.fn() }));
vi.mock('./schedule/repo', async (importOriginal) => {
	const actual = await importOriginal<typeof import('./schedule/repo')>();
	return { ...actual, scheduleOwner: vi.fn(actual.scheduleOwner) };
});

let userId: number;
beforeEach(async () => {
	await resetDb();
	userId = await addUser('yuriy@example.com', 'Юрій');
	vi.mocked(sendSlack).mockReset().mockResolvedValue(true);
});

const walkAt = (local: string) => createWalk({ userId, peeCount: 2, pooCount: 1, now: k(local) });

test('sends once when the walk is 30 minutes late', async () => {
	await walkAt('2026-12-11T07:45');
	await walkAt('2026-12-11T14:10');
	expect(await reminderTick(k('2026-12-11T20:29'))).toBe('none');
	expect(await reminderTick(k('2026-12-11T20:30'))).toBe('sent');
	expect(await reminderTick(k('2026-12-11T20:31'))).toBe('none');
	expect(sendSlack).toHaveBeenCalledTimes(1);
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toBe('⏰ Час вигуляти Рутіка. Остання прогулянка була о 14:10 (6 год тому).');
});

test('a recorded walk cancels the reminder for its slot', async () => {
	await walkAt('2026-12-11T07:45');
	await walkAt('2026-12-11T14:10');
	await walkAt('2026-12-11T20:05');
	expect(await reminderTick(k('2026-12-11T20:45'))).toBe('none');
	expect(sendSlack).not.toHaveBeenCalled();
});

test('empty database: morning reminder at 08:30', async () => {
	expect(await reminderTick(k('2026-12-11T08:30'))).toBe('sent');
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toBe('⏰ Час вигуляти Рутіка.');
});

test('Slack failure does not throw and is not retried on the next tick', async () => {
	vi.mocked(sendSlack).mockResolvedValue(false);
	expect(await reminderTick(k('2026-12-11T08:30'))).toBe('sent');
	expect(await reminderTick(k('2026-12-11T08:31'))).toBe('none');
});

test('after the evening walk nothing is due until the next morning', async () => {
	await walkAt('2026-12-11T07:45');
	await walkAt('2026-12-11T14:10');
	await walkAt('2026-12-11T21:45');
	expect(await reminderTick(k('2026-12-11T23:30'))).toBe('none');
	expect(sendSlack).not.toHaveBeenCalled();
});

test('a reminder that falls due in quiet hours is marked once and not sent', async () => {
	await walkAt('2026-12-11T07:45');
	await walkAt('2026-12-11T14:10');
	// п'ять вечорів поспіль гуляли о 21:40: сьогоднішня вечірня очікується о 21:40, нагадування о 22:10 (тихі години)
	for (let d = 6; d <= 10; d++) await walkAt(`2026-12-${String(d).padStart(2, '0')}T21:40`);
	expect(await reminderTick(k('2026-12-11T22:09'))).toBe('none');
	expect(await reminderTick(k('2026-12-11T22:10'))).toBe('silenced');
	expect(await reminderTick(k('2026-12-11T22:11'))).toBe('none');
	expect(sendSlack).not.toHaveBeenCalled();
});

// 2026-12-11 — п'ятниця (день 4)
test('the reminder names whose turn it is', async () => {
	await setScheduleCell({ weekday: 4, slot: 2, userId });
	await walkAt('2026-12-11T07:45');
	await walkAt('2026-12-11T14:10');
	expect(await reminderTick(k('2026-12-11T20:30'))).toBe('sent');
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toBe('⏰ Час вигуляти Рутіка. Черга: Юрій. Остання прогулянка була о 14:10 (6 год тому).');
});

test("another slot's owner is not named", async () => {
	await setScheduleCell({ weekday: 4, slot: 1, userId });
	expect(await reminderTick(k('2026-12-11T08:30'))).toBe('sent');
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toBe('⏰ Час вигуляти Рутіка.');
});

test('a failing owner lookup still sends the reminder, without a name', async () => {
	vi.mocked(scheduleOwner).mockRejectedValueOnce(new Error('db down'));
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	try {
		expect(await reminderTick(k('2026-12-11T08:30'))).toBe('sent');
		expect(vi.mocked(sendSlack).mock.calls[0][0]).toBe('⏰ Час вигуляти Рутіка.');
		expect(log).toHaveBeenCalledTimes(1);
	} finally {
		log.mockRestore();
	}
});

test('a silenced reminder does not look up the owner', async () => {
	vi.mocked(scheduleOwner).mockClear();
	await walkAt('2026-12-11T07:45');
	await walkAt('2026-12-11T14:10');
	for (let d = 6; d <= 10; d++) await walkAt(`2026-12-${String(d).padStart(2, '0')}T21:40`);
	expect(await reminderTick(k('2026-12-11T22:10'))).toBe('silenced');
	expect(scheduleOwner).not.toHaveBeenCalled();
});
