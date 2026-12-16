import { expect, test } from 'vitest';
import { LEASH, MAX_DT, dogY, needsButton, newGame, resume, speedAt, step, type GameState } from './core';

// без зупинок, Персика й нових предметів
const calm = (h = 211) => {
	const s = newGame(h);
	s.nextSit = Infinity;
	s.nextCat = Infinity;
	s.nextGap = Infinity;
	return s;
};
const run = (s: GameState, secs: number, rnd: () => number = () => 0.99) => {
	for (let i = 0; i < secs * 60; i++) step(s, 1 / 60, rnd);
};
const atMouth = (s: GameState, type: 'snow' | 'yellow' | 'poo' | 'treat') =>
	s.items.push({ type, x: s.dogX, y: dogY(s) - 7, seen: false });

test('speed grows from 42 to the cap of 125', () => {
	expect(speedAt(0)).toBe(42);
	expect(speedAt(30)).toBe(75);
	expect(speedAt(1000)).toBe(125);
});
test('Svitlana follows the finger; Rutik lags but never leaves the leash', () => {
	const s = calm();
	s.tx = 82;
	step(s, 1 / 60, () => 0.99);
	expect(s.gx).toBeCloseTo(45 + 260 / 60, 3);
	expect(s.dogX).toBeGreaterThan(45);
	expect(s.dogX).toBeLessThan(s.gx);
	for (let i = 0; i < 120; i++) {
		step(s, 1 / 60, () => 0.99);
		expect(Math.abs(s.dogX - s.gx)).toBeLessThanOrEqual(LEASH + 1e-6);
	}
	expect(s.gx).toBeCloseTo(82, 6);
	expect(s.dogX).toBeCloseTo(82, 0);
});
test('clean snow scores one', () => {
	const s = calm();
	atMouth(s, 'snow');
	step(s, 1 / 60, () => 0.99);
	expect(s.score).toBe(1);
	expect(s.events).toContain('crunch');
	expect(s.items).toHaveLength(0);
});
test.each(['yellow', 'poo'] as const)('%s costs a life; the third ends the game', (type) => {
	const s = calm();
	for (let i = 0; i < 3; i++) {
		atMouth(s, type);
		step(s, 1 / 60, () => 0.99);
	}
	expect(s.lives).toBe(0);
	expect(s.over).toBe(true);
	expect(s.events.filter((e) => e === 'yuck')).toHaveLength(3);
	expect(s.events).toContain('over');
	const t = s.t;
	step(s, 1 / 60, () => 0.99);
	expect(s.t).toBe(t);
});
test('a nasty that passes uneaten is saved exactly once', () => {
	const s = calm();
	s.items.push({ type: 'yellow', x: 10, y: dogY(s) + 7, seen: false });
	run(s, 0.1);
	expect(s.saved).toBe(1);
	const clean = calm();
	clean.items.push({ type: 'snow', x: 10, y: dogY(clean) + 7, seen: false });
	run(clean, 0.1);
	expect(clean.saved).toBe(0);
});
test('a treat makes Rutik obedient for 3 seconds', () => {
	const s = calm();
	atMouth(s, 'treat');
	step(s, 1 / 60, () => 0.99);
	expect(s.obey).toBe(3);
	expect(s.events).toContain('treat');
	run(s, 3.1);
	expect(s.obey).toBeLessThanOrEqual(0);
});
test('food ahead drags Rutik sideways, but not while obedient to a nasty', () => {
	const pulled = calm();
	pulled.items.push({ type: 'yellow', x: 70, y: dogY(pulled) - 30, seen: false });
	run(pulled, 0.3);
	expect(pulled.dogX).toBeGreaterThan(45.5);
	const good = calm();
	good.obey = 3;
	good.items.push({ type: 'yellow', x: 70, y: dogY(good) - 30, seen: false });
	run(good, 0.3);
	expect(good.dogX).toBeCloseTo(45, 3);
});
test('sitting freezes time and field until the button; tempo is kept', () => {
	const s = calm();
	s.nextSit = 0;
	s.items.push({ type: 'snow', x: 10, y: 20, seen: false });
	step(s, 1 / 60, () => 0.1); // r < 0.45 → сідає
	expect(s.sit).toBe(true);
	expect(s.events).toContain('sit');
	expect(needsButton(s)).toBe('go');
	const t = s.t,
		y = s.items[0].y,
		scroll = s.scroll;
	run(s, 2);
	expect([s.t, s.items[0].y, s.scroll]).toEqual([t, y, scroll]);
	expect(s.sitT).toBeCloseTo(2, 1);
	resume(s);
	expect(s.sit).toBe(false);
	expect(s.events).toContain('go');
	expect(needsButton(s)).toBeNull();
	step(s, 1 / 60, () => 0.99);
	expect(s.items[0].y).toBeCloseTo(y + speedAt(t) / 60, 1);
});
test('Svitlana cannot walk away from a stopped Rutik', () => {
	const s = calm();
	s.nextSit = 0;
	step(s, 1 / 60, () => 0.1);
	s.tx = 82;
	run(s, 1);
	expect(s.gx).toBeLessThanOrEqual(s.dogX + LEASH);
});
test('pee passes by itself after 2.2 s and leaves a puddle', () => {
	const s = calm();
	s.nextSit = 0;
	step(s, 1 / 60, () => 0.5); // 0.45 ≤ r < 0.8 → пісь
	expect(s.biz).toMatchObject({ kind: 'pee', done: false });
	expect(s.events).toContain('pee');
	expect(needsButton(s)).toBeNull();
	resume(s);
	expect(s.biz).not.toBeNull();
	const t = s.t;
	run(s, 2.3);
	expect(s.biz).toBeNull();
	expect(s.pee).toBe(1);
	expect(s.events).toContain('peedone');
	expect(s.prints.some((p) => p.k === 'pee')).toBe(true);
	expect(s.t).toBeLessThan(t + 0.15);
});
test('poo waits for the clean-up button', () => {
	const s = calm();
	s.nextSit = 0;
	step(s, 1 / 60, () => 0.9); // r ≥ 0.8 → как
	run(s, 2.3);
	expect(s.biz).toMatchObject({ kind: 'poo', done: true });
	expect(s.events).toContain('poodone');
	expect(needsButton(s)).toBe('clean');
	const t = s.t;
	run(s, 3);
	expect(s.t).toBe(t);
	resume(s);
	expect(s.biz).toBeNull();
	expect(s.poo).toBe(1);
	expect(s.events).toContain('cleaned');
});
test('the next stop comes 8–16 s later, and never while Persyk is on screen', () => {
	const s = calm();
	s.nextSit = 0;
	step(s, 1 / 60, () => 0.1);
	expect(s.nextSit).toBeGreaterThanOrEqual(8);
	expect(s.nextSit).toBeLessThanOrEqual(16);
	const c = calm();
	c.nextSit = 0;
	c.cat = { x: 5, y: -10, warn: 0.7, hit: false };
	step(c, 1 / 60, () => 0.1);
	expect(c.sit).toBe(false);
	expect(c.biz).toBeNull();
});
test('Persyk warns for 0.7 s, then outruns the field; a hit costs one life once', () => {
	const s = calm();
	s.nextCat = 0;
	step(s, 1 / 60, () => 0.5);
	expect(s.cat).toMatchObject({ y: -10, hit: false });
	expect(s.cat!.warn).toBeCloseTo(0.7, 1);
	expect(s.events).toContain('persyk');
	run(s, 0.6);
	expect(s.cat!.y).toBe(-10);
	run(s, 0.3);
	expect(s.cat!.y).toBeGreaterThan(-10);
	s.cat!.x = s.dogX;
	s.cat!.y = dogY(s) - 5;
	run(s, 0.1);
	expect(s.lives).toBe(2);
	expect(s.events.filter((e) => e === 'cathit')).toHaveLength(1);
	run(s, 3);
	expect(s.cat).toBeNull();
	expect(s.nextCat).toBeGreaterThanOrEqual(8);
	expect(s.nextCat).toBeLessThanOrEqual(16);
});
test('items appear only inside the field and their mix follows the roll', () => {
	const roll = (r: number) => {
		const s = calm();
		s.nextGap = 0;
		step(s, 1 / 60, () => r);
		return s.items[0];
	};
	expect(roll(0.01).type).toBe('treat');
	expect(roll(0.99).type).toBe('snow');
	expect(['yellow', 'poo']).toContain(roll(0.2).type);
	expect(roll(0).x).toBe(9);
	expect(roll(0.999).x).toBeLessThan(81);
});
test('footprints of paws and boots are left and scroll away', () => {
	const s = calm();
	run(s, 1);
	expect(s.prints.some((p) => p.k === 'paw')).toBe(true);
	expect(s.prints.some((p) => p.k === 'boot')).toBe(true);
	run(s, 20);
	expect(s.prints.every((p) => p.y < s.h + 4)).toBe(true);
});
test('a huge time step (tab was hidden) is clamped to 0.05 s', () => {
	const s = calm();
	step(s, 30, () => 0.99);
	expect(s.t).toBeCloseTo(MAX_DT, 5);
	const z = calm();
	step(z, 0, () => 0.99);
	expect(Number.isFinite(z.dogX)).toBe(true);
});
