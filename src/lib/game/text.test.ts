import { expect, test } from 'vitest';
import { PHRASES, summary, verdict } from './text';

test('verdict by score', () => {
	expect(verdict(9)).toBe('Мити зуби. Двічі.');
	expect(verdict(10)).toBe('Нормальна прогулянка, зуби все одно мити.');
	expect(verdict(29)).toBe('Нормальна прогулянка, зуби все одно мити.');
	expect(verdict(30)).toBe('Майже вихована собака.');
	expect(verdict(59)).toBe('Майже вихована собака.');
	expect(verdict(60)).toBe('Ідеальна прогулянка. Не вірю.');
});
test('summary declines the noun and lists pee and poo', () => {
	expect(summary({ saved: 1, pee: 2, poo: 1 })).toBe('Врятовано від 1 гидоти. За прогулянку: 2 пісь, 1 как.');
	expect(summary({ saved: 5, pee: 0, poo: 0 })).toBe('Врятовано від 5 гидот. За прогулянку: 0 пісь, 0 как.');
	expect(summary({ saved: 21, pee: 0, poo: 0 })).toContain('від 21 гидоти');
	expect(summary({ saved: 11, pee: 0, poo: 0 })).toContain('від 11 гидот.');
});
test("the first sitting phrase is the owner's", () => {
	expect(PHRASES.sit[0]).toBe('Рутік, чого ти сіла?');
	expect(PHRASES.sit.length).toBeGreaterThanOrEqual(5);
});
