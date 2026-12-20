import { expect, test } from 'vitest';
import { effectText, quipResult, quipSafe, slackProbeText, slackSessionText } from './texts';
import type { Exit } from './types';

test('quipSafe thresholds', () => {
	expect([10, 30, 120, 600, 1800].map(quipSafe)).toEqual([
		'Цього вистачить, щоб зачинити двері. І одразу відчинити.', 'Сміття винести вже можна. Бігом і без розмов із сусідами.',
		'Кава з автомата внизу вже реальна. Латте ще ні.', 'Магазин біля дому, але лише якщо без черги.', 'Кіно без Рутіка. Короткометражне.']);
});
test('effectText', () => {
	const a = { longest: 120, target: 120, streak: 2, twoFails: false };
	expect(effectText({ ...a, state: 'С' })).toBe('Сесія в залік: 2 з 3 поспіль на цілі.');
	expect(effectText({ ...a, state: 'С', longest: 80 })).toBe('До цілі етапу ще 40 с.');
	expect(effectText({ ...a, state: 'Н' })).toBe('У залік «3 поспіль» не йде: була напруга.');
	expect(effectText({ ...a, state: 'З' })).toBe('Лічильник «3 поспіль» почнеться заново.');
	expect(effectText({ ...a, state: 'З', twoFails: true })).toBe('Друга сесія зі зривом поспіль: на головному екрані чекає порада.');
});
test('slack texts', () => {
	const exits = [{ s: 35, r: 'calm' }, { s: 70, r: 'fail' }, { s: 35, r: 'calm' }] as Exit[];
	expect(slackSessionText({ by: 'Юрчик', stage: 3, exits, target: 120, streak: 0 })).toBe(
		`🏠 Сам удома · Юрчик · етап 3 · найдовший вихід 35 с · виходів 3, зривів 1 · лічильник «3 поспіль» з нуля. ${quipResult('З', 3)}`);
	expect(slackSessionText({ by: 'Світланка', stage: 3, exits: [{ s: 120, r: 'calm' }], target: 120, streak: 1 })).toBe(
		`🏠 Сам удома · Світланка · етап 3 · найдовший вихід 2 хв · виходів 1, без зривів · 1 з 3 поспіль на цілі. ${quipResult('С', 1)}`);
	expect(slackProbeText('Юрчик', 28)).toBe('🏠 Сам удома · Юрчик · пробний вихід: 28 с до першого гавкоту.');
});
