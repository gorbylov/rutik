import { expect, test } from 'vitest';
import { decideReminder, expectedSlotMinutes, nextWalk } from './forecast';
import { S, history, k, w } from './testkit';

const now = k('2026-12-11T16:30');

test('no walks at all: defaults, next is the slot not yet missed', () => {
	expect(expectedSlotMinutes(0, [], now, S)).toBe(480);
	expect(nextWalk([], now, S)).toMatchObject({ slot: 1, dogDate: '2026-12-11', at: k('2026-12-11T14:00') });
});

test('fewer than 5 days of history: defaults', () => {
	expect(expectedSlotMinutes(2, history(4), now, S)).toBe(1200);
});

test('5+ days: median of first walk per slot per day', () => {
	expect(expectedSlotMinutes(0, history(10), now, S)).toBe(465);
	expect(expectedSlotMinutes(2, history(10), now, S)).toBe(1210);
});

test('only the first walk of a slot counts, and only the last 14 days', () => {
	const ws = [...history(5), w('2026-12-10T09:30'), w('2026-11-20T10:30'), w('2026-11-21T10:30')];
	expect(expectedSlotMinutes(0, ws, now, S)).toBe(465);
});

test('after morning and day walks next is evening', () => {
	const ws = [...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10')];
	expect(nextWalk(ws, now, S)).toMatchObject({ slot: 2, at: k('2026-12-11T20:10') });
});

test('all three done: tomorrow morning', () => {
	const ws = [...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10'), w('2026-12-11T15:00'), w('2026-12-11T20:00')];
	expect(nextWalk(ws, k('2026-12-11T21:00'), S)).toMatchObject({ slot: 0, dogDate: '2026-12-12', at: k('2026-12-12T07:45') });
});

test('missed slot rolls forward when the next slot time arrives', () => {
	const ws = history(10);
	expect(nextWalk(ws, k('2026-12-11T14:09'), S).slot).toBe(0);
	expect(nextWalk(ws, k('2026-12-11T14:10'), S).slot).toBe(1);
});

test('walk without poo shifts next 60 min earlier, not closer than 2h', () => {
	expect(nextWalk([...history(10), w('2026-12-11T14:10', 2, 0)], now, S).at).toEqual(k('2026-12-11T19:10'));
	const close = [...history(10), w('2026-12-11T07:45'), w('2026-12-11T18:30', 0, 1)];
	expect(nextWalk(close, k('2026-12-11T18:35'), S)).toMatchObject({ slot: 0, dogDate: '2026-12-12' });
	// прогулянка о 17:20 ще в денному слоті (межа 17:30); 20:10 − 60 хв = 19:10 ближче ніж 2 год, тож 19:20
	const lateDay = [...history(10), w('2026-12-11T07:45'), w('2026-12-11T17:20', 0, 1)];
	expect(nextWalk(lateDay, k('2026-12-11T17:25'), { ...S, slotDefaults: [480, 840, 1260] }).at).toEqual(k('2026-12-11T19:20'));
});

test('max interval caps the wait, except when the cap falls in quiet hours', () => {
	const short = { ...S, maxIntervalMin: 180 };
	expect(nextWalk([...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10')], now, short).at).toEqual(k('2026-12-11T17:10'));
	const evening = [...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10'), w('2026-12-11T20:10')];
	expect(nextWalk(evening, k('2026-12-11T21:00'), short).at).toEqual(k('2026-12-12T07:45'));
});

test('reminder: 30 min after expected, once, silent in quiet hours', () => {
	const ws = [...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10')];
	expect(decideReminder(ws, new Set(), k('2026-12-11T20:39'), S)).toBeNull();
	expect(decideReminder(ws, new Set(), k('2026-12-11T20:40'), S)).toMatchObject({ key: '2026-12-11:2', dogDate: '2026-12-11', slot: 2, send: true });
	expect(decideReminder(ws, new Set(['2026-12-11:2']), k('2026-12-11T20:45'), S)).toBeNull();
	const lateEvening = { ...S, slotDefaults: [480, 840, 1300] as [number, number, number] };
	expect(decideReminder([w('2026-12-11T07:45'), w('2026-12-11T14:10')], new Set(), k('2026-12-11T22:10'), lateEvening)).toMatchObject({ send: false });
});

test('reminder works with an empty database', () => {
	expect(decideReminder([], new Set(), k('2026-12-11T08:30'), S)).toMatchObject({ key: '2026-12-11:0', send: true });
});
