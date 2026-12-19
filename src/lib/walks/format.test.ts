import { expect, test } from 'vitest';
import { ago, dayTitle, marks, marksLabel, marksText, sinceText, slackReminderText, slackWalkText } from './format';
import { S, k, w } from './testkit';

test('marks repeat emoji', () => {
	expect(marks({ peeCount: 2, pooCount: 1 })).toBe('💦💦 💩');
	expect(marks({ peeCount: 0, pooCount: 3 })).toBe('💩💩💩');
	expect(marks({ peeCount: 0, pooCount: 0 })).toBe('');
});

test('marksText names what is missing', () => {
	expect(marksText({ peeCount: 2, pooCount: 1 })).toBe('💦💦 💩');
	expect(marksText({ peeCount: 3, pooCount: 0 })).toBe('💦💦💦, без 💩');
	expect(marksText({ peeCount: 0, pooCount: 1 })).toBe('💩, без 💦');
	expect(marksText({ peeCount: 0, pooCount: 0 })).toBe('без 💦 і 💩');
});

test('marksLabel', () => {
	expect(marksLabel({ peeCount: 2, pooCount: 1 })).toBe('пісь: 2, как: 1');
});

test.each([
	[1, '1 хвилину'], [2, '2 хвилини'], [5, '5 хвилин'], [11, '11 хвилин'], [21, '21 хвилину'], [59, '59 хвилин'],
	[60, '1 годину 0 хвилин'], [61, '1 годину 1 хвилину'], [125, '2 години 5 хвилин'], [395, '6 годин 35 хвилин'],
	[1261, '21 годину 1 хвилину'], [0, '0 хвилин'], [-5, '0 хвилин']
])('sinceText %i min', (m, text) => {
	expect(sinceText(m * 60000)).toBe(text);
});

test('ago', () => {
	const now = k('2026-12-11T16:30');
	expect(ago(k('2026-12-11T16:30'), now, S)).toBe('щойно');
	expect(ago(k('2026-12-11T16:05'), now, S)).toBe('25 хв тому');
	expect(ago(k('2026-12-11T12:10'), now, S)).toBe('4 год тому');
	expect(ago(k('2026-12-10T14:10'), now, S)).toBe('вчора о 14:10');
	expect(ago(k('2026-12-09T14:10'), now, S)).toBe('середа, 9 грудня о 14:10');
});

test('dayTitle', () => {
	const now = k('2026-12-11T16:30');
	expect(dayTitle('2026-12-11', now, S)).toBe('Сьогодні');
	expect(dayTitle('2026-12-10', now, S)).toBe('Вчора');
	expect(dayTitle('2026-12-09', now, S)).toBe('середа, 9 грудня');
});

test('slack texts', () => {
	expect(slackWalkText(w('2026-12-11T14:10', 2, 1), 'Юрій', S)).toBe('🐕 Рутіка вигуляно о 14:10 · Юрій · 💦💦 💩');
	expect(slackWalkText(w('2026-12-11T14:10', 1, 0), 'Олена', S)).toBe('🐕 Рутіка вигуляно о 14:10 · Олена · 💦, без 💩');
	expect(slackReminderText(w('2026-12-11T14:10'), k('2026-12-11T20:40'), S, 'Юра')).toBe('⏰ Час вигуляти Рутіка. Черга: Юра. Остання прогулянка була о 14:10 (6 год тому).');
	expect(slackReminderText(null, k('2026-12-11T08:30'), S, 'Світлана')).toBe('⏰ Час вигуляти Рутіка. Черга: Світлана.');
	expect(slackReminderText(w('2026-12-11T14:10'), k('2026-12-11T20:40'), S)).toBe('⏰ Час вигуляти Рутіка. Остання прогулянка була о 14:10 (6 год тому).');
	expect(slackReminderText(null, k('2026-12-11T08:30'), S)).toBe('⏰ Час вигуляти Рутіка.');
});
