import { expect, test } from 'vitest';
import { S, k } from './testkit';
import {
	addDays, atDogDayMinutes, dayStartMin, dogDate, dogDayStart, fmtTime, isQuiet, localParts,
	minutesIntoDogDay, parseLocalInput, slotOf, toLocalInput
} from './time';
import { DEFAULT_PEE_BY_SLOT } from './types';

test('local parts and formatting use the given zone', () => {
	expect(localParts(new Date('2026-12-11T12:10:00Z'), 'Europe/Kyiv')).toEqual({ y: 2026, m: 12, d: 11, h: 14, min: 10 });
	expect(fmtTime(new Date('2026-07-01T04:05:00Z'), 'Europe/Kyiv')).toBe('07:05');
	expect(fmtTime(new Date('2026-12-11T22:00:00Z'), 'Europe/Kyiv')).toBe('00:00');
});

test('dog day starts at 02:00', () => {
	expect(dayStartMin(S)).toBe(120);
	expect(dogDate(k('2026-12-11T01:59'), S)).toBe('2026-12-10');
	expect(dogDate(k('2026-12-11T02:00'), S)).toBe('2026-12-11');
	expect(dogDayStart('2026-12-11', S)).toEqual(k('2026-12-11T02:00'));
	expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
	expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
});

test('slots: boundaries 02:00, 11:00, 17:00', () => {
	expect(slotOf(k('2026-12-11T10:59'), S)).toBe(0);
	expect(slotOf(k('2026-12-11T11:00'), S)).toBe(1);
	expect(slotOf(k('2026-12-11T16:59'), S)).toBe(1);
	expect(slotOf(k('2026-12-11T17:00'), S)).toBe(2);
	expect(slotOf(k('2026-12-12T00:30'), S)).toBe(2);
});

test('minutes into dog day pass midnight', () => {
	expect(minutesIntoDogDay(k('2026-12-11T14:10'), S)).toBe(850);
	expect(minutesIntoDogDay(k('2026-12-12T00:30'), S)).toBe(1470);
	expect(atDogDayMinutes('2026-12-11', 1470, S)).toEqual(k('2026-12-12T00:30'));
});

test('quiet hours wrap midnight', () => {
	expect(isQuiet(k('2026-12-11T22:00'), S)).toBe(true);
	expect(isQuiet(k('2026-12-11T06:59'), S)).toBe(true);
	expect(isQuiet(k('2026-12-11T07:00'), S)).toBe(false);
	expect(isQuiet(k('2026-12-11T21:59'), S)).toBe(false);
});

test('local input round trip is in Kyiv time, not server time', () => {
	expect(parseLocalInput('2026-07-01T14:10', 'Europe/Kyiv')!.toISOString()).toBe('2026-07-01T11:10:00.000Z');
	expect(toLocalInput(new Date('2026-12-11T12:10:00Z'), 'Europe/Kyiv')).toBe('2026-12-11T14:10');
	expect(parseLocalInput('garbage', 'Europe/Kyiv')).toBeNull();
	expect(parseLocalInput('2026-13-40T99:99', 'Europe/Kyiv')).toBeNull();
});

// Переведення годинника 2026: 29 березня 03:00→04:00, 25 жовтня 04:00→03:00
test('DST spring forward', () => {
	expect(dogDate(k('2026-03-29T04:30'), S)).toBe('2026-03-29');
	expect(slotOf(k('2026-03-29T04:30'), S)).toBe(0);
	expect(atDogDayMinutes('2026-03-29', 480, S)).toEqual(k('2026-03-29T08:00'));
	expect(k('2026-03-29T08:00').toISOString()).toBe('2026-03-29T05:00:00.000Z');
});

test('DST fall back', () => {
	expect(dogDate(k('2026-10-25T08:00'), S)).toBe('2026-10-25');
	expect(minutesIntoDogDay(k('2026-10-25T08:00'), S)).toBe(480);
	expect(dogDate(new Date('2026-10-25T00:30:00Z'), S)).toBe('2026-10-25');
	expect(k('2026-10-25T08:00').toISOString()).toBe('2026-10-25T06:00:00.000Z');
});

test('the usual pee count follows the slot of the moment', () => {
	expect(DEFAULT_PEE_BY_SLOT[slotOf(k('2026-12-11T09:00'), S)]).toBe(5);
	expect(DEFAULT_PEE_BY_SLOT[slotOf(k('2026-12-11T15:00'), S)]).toBe(2);
	expect(DEFAULT_PEE_BY_SLOT[slotOf(k('2026-12-11T20:30'), S)]).toBe(3);
	// Нічна прогулянка після опівночі належить вечірньому слоту попереднього «собачого дня».
	expect(DEFAULT_PEE_BY_SLOT[slotOf(k('2026-12-12T00:30'), S)]).toBe(3);
});
