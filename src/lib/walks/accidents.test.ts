import { expect, test } from 'vitest';
import { PLACES, isPlace, placeInto, placeName, slackAccidentText, type Accident, type Place } from './accidents';
import { S, k } from './testkit';

const a = (place: Place, pee: number, poo: number): Accident =>
	({ id: 1, happenedAt: k('2026-12-14T16:30'), userId: 1, place, peeCount: pee, pooCount: poo, createdAt: k('2026-12-14T16:30') });

test('place names', () => {
	expect(PLACES.map(placeName)).toEqual(['підлога', 'диван', 'ліжко']);
	expect(PLACES.map(placeInto)).toEqual(['на підлогу', 'на диван', 'на ліжко']);
});
test('isPlace accepts only the three codes', () => {
	expect(['floor', 'sofa', 'bed'].every(isPlace)).toBe(true);
	expect([undefined, '', 'kitchen', 1].some(isPlace)).toBe(false);
});
test('slack text names the place and shows only non-zero marks', () => {
	expect(slackAccidentText(a('sofa', 1, 0), 'Юрій', S)).toBe('😤 Рутік нашкодила на диван о 16:30 · Юрій · 💦');
	expect(slackAccidentText(a('bed', 2, 1), 'Олена', S)).toBe('😤 Рутік нашкодила на ліжко о 16:30 · Олена · 💦💦 💩');
});
