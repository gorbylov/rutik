import { expect, test } from 'vitest';
import { PAL, SPR } from './sprites';

test.each(Object.entries(SPR))('%s is a rectangle and every pixel has a colour', (_name, rows) => {
	expect(new Set(rows.map((r) => r.length)).size).toBe(1);
	for (const ch of rows.join('')) if (ch !== '.') expect(PAL[ch]).toMatch(/^#[0-9a-f]{6}$/);
});
test('Rutik is drawn like the logo: cream fur, blue collar, long legs', () => {
	expect(PAL.f).toBe('#ecc995');
	expect(PAL.B).toBe('#5bb4d8');
	expect(SPR.dogA).toHaveLength(19); // 14 рядків голови й тулуба + 5 рядків лап у кадрі
	expect(SPR.dogA[0]).toHaveLength(15);
});
