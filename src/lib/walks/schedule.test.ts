import { expect, test } from 'vitest';
import { nextPerson, parseCell, turnOf, weekTotals, weekdayOf, whoOf } from './schedule';
import type { Slot } from './types';

const people = [{ id: 1, name: 'Юра' }, { id: 3, name: 'Світлана' }];
// Графік із картинки власника: [слот][день], значення — id.
const PLAN = [[3, 1, 1, 1, 3, 3, 3], [3, 3, 3, 3, 3, 3, 1], [1, 3, 3, 3, 1, 3, 1]];
const cells = PLAN.flatMap((row, slot) => row.map((userId, weekday) => ({ weekday, slot: slot as Slot, userId })));

test('weekdayOf counts from Monday', () => {
	expect(weekdayOf('2026-12-14')).toBe(0);
	expect(weekdayOf('2026-12-11')).toBe(4);
	expect(weekdayOf('2026-12-20')).toBe(6);
});

test('parseCell accepts form strings and rejects garbage', () => {
	expect(parseCell('6', '2', '3')).toEqual({ weekday: 6, slot: 2, userId: 3 });
	expect(parseCell('0', '0', '1')).toEqual({ weekday: 0, slot: 0, userId: 1 });
	expect(parseCell('0', '0', '2147483647')).toEqual({ weekday: 0, slot: 0, userId: 2147483647 });
	for (const bad of [['7', '0', '1'], ['-1', '0', '1'], ['1.5', '0', '1'], ['', '0', '1'], [null, '0', '1'], ['abc', '0', '1'],
		['0', '3', '1'], ['0', '', '1'], ['0', '0', '0'], ['0', '0', '-2'], ['0', '0', 'x'], ['0', '0', null],
		['0', '0', '2147483648'], ['0', '0', '99999999999999999999']]) {
		expect(parseCell(bad[0], bad[1], bad[2])).toBeNull();
	}
});

test('nextPerson cycles through people', () => {
	expect(nextPerson(people, 1)).toEqual(people[1]);
	expect(nextPerson(people, 3)).toEqual(people[0]);
	expect(nextPerson(people, null)).toEqual(people[0]);
	expect(nextPerson(people, 99)).toEqual(people[0]);
	expect(nextPerson([people[0]], 1)).toEqual(people[0]);
	expect(nextPerson([], null)).toBeNull();
});

test('whoOf names the owner and marks my cells', () => {
	expect(whoOf(cells, people, 1, 1, 0)).toEqual({ name: 'Юра', mine: true });
	expect(whoOf(cells, people, 3, 1, 0)).toEqual({ name: 'Юра', mine: false });
	expect(whoOf([], people, 1, 1, 0)).toBeNull();
	expect(whoOf([{ weekday: 1, slot: 0, userId: 99 }], people, 1, 1, 0)).toBeNull();
});

test('turnOf: today, tomorrow and the week boundary', () => {
	// П'ятниця 2026-12-11, наступна — обід.
	expect(turnOf(cells, people, 1, { slot: 1, dogDate: '2026-12-11' }, '2026-12-11')).toEqual({ name: 'Світлана', mine: false, when: 'Обід' });
	expect(turnOf(cells, people, 1, { slot: 2, dogDate: '2026-12-11' }, '2026-12-11')).toEqual({ name: 'Юра', mine: true, when: 'Вечір' });
	// Неділя 2026-12-13, усе зроблено: наступна — ранок понеділка.
	expect(turnOf(cells, people, 3, { slot: 0, dogDate: '2026-12-14' }, '2026-12-13')).toEqual({ name: 'Світлана', mine: true, when: 'Завтра, ранок' });
	expect(turnOf([], people, 1, { slot: 0, dogDate: '2026-12-14' }, '2026-12-13')).toBeNull();
});

test('weekTotals counts every listed person', () => {
	expect(weekTotals(cells, people)).toEqual([{ id: 1, name: 'Юра', count: 7 }, { id: 3, name: 'Світлана', count: 14 }]);
	expect(weekTotals([], people).map((t) => t.count)).toEqual([0, 0]);
});
