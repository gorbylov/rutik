import { expect, test } from 'vitest';
import { PLACES, accidentLabel, isPlace, nextPlace, placeInto, placeName, slackAccidentText, walkLabel, type Accident, type Place } from './accidents';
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
test('arrow keys move between places and wrap; other keys do nothing', () => {
	expect(nextPlace('floor', 'ArrowRight')).toBe('sofa');
	expect(nextPlace('bed', 'ArrowDown')).toBe('floor');
	expect(nextPlace('floor', 'ArrowLeft')).toBe('bed');
	expect(nextPlace('sofa', 'ArrowUp')).toBe('floor');
	expect(nextPlace('sofa', 'Home')).toBe('floor');
	expect(nextPlace('sofa', 'End')).toBe('bed');
	expect(nextPlace('sofa', 'Enter')).toBeNull();
});
test('labels for screen readers carry everything the eye sees', () => {
	expect(accidentLabel({ time: '16:30', userName: 'Юрій', place: 'sofa', peeCount: 1, pooCount: 0 }))
		.toBe('Змінити запис «вдома» о 16:30: на диван, Юрій, пісь: 1, как: 0');
	expect(walkLabel({ time: '09:24', userName: 'Олена', peeCount: 2, pooCount: 1 }))
		.toBe('Змінити прогулянку о 09:24: Олена, пісь: 2, как: 1');
});
