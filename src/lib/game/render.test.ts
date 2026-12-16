import { expect, test } from 'vitest';
import { newGame, type GameState } from './core';
import { drawGame } from './render';
import { LEASH_COLOR, SNOW } from './sprites';

type Rect = { color: string; x: number; y: number; w: number; h: number };
const paint = (s: GameState): Rect[] => {
	const rects: Rect[] = [];
	let color = '';
	drawGame(
		{
			set fillStyle(v: string | CanvasGradient | CanvasPattern) {
				color = String(v);
			},
			get fillStyle() {
				return color;
			},
			fillRect(x: number, y: number, w: number, h: number) {
				rects.push({ color, x, y, w, h });
			}
		},
		s
	);
	return rects;
};
const colors = (s: GameState) => new Set(paint(s).map((r) => r.color));

const FUR = '#ecc995', MUZZLE = '#5a5552', PUDDLE = '#f3d861', GINGER = '#e8862a', COAT = '#c2356b';

test('a walking frame fills the field and draws both heroes with integer pixels', () => {
	const s = newGame(211), rects = paint(s);
	expect(rects[0]).toEqual({ color: SNOW, x: 0, y: 0, w: 90, h: 211 });
	expect(colors(s)).toContain(FUR);
	expect(colors(s)).toContain(COAT);
	expect(colors(s)).toContain(LEASH_COLOR);
	for (const r of rects) expect([r.x, r.y, r.w, r.h].every(Number.isInteger)).toBe(true);
	expect(colors(s)).not.toContain(MUZZLE); // на ходу Рутік видно зі спини
});

test('sitting is animated: skid, turn to face us, then look around', () => {
	const s = newGame(211);
	s.sit = true;
	s.sitT = 0.05;
	expect(colors(s)).not.toContain(MUZZLE);
	s.sitT = 0.2;
	expect(colors(s)).toContain(MUZZLE);
	const frame = (t: number) => {
		s.sitT = t;
		return JSON.stringify(paint(s));
	};
	expect(new Set([frame(0.5), frame(1.2), frame(2.5), frame(3.8)]).size).toBe(4); // прямо, вліво, вправо, язик
});

test('peeing grows a puddle; a finished poo is drawn behind her', () => {
	const s = newGame(211);
	s.biz = { kind: 'pee', t: 0.2, done: false };
	expect(colors(s)).not.toContain(PUDDLE);
	s.biz.t = 1.5;
	expect(colors(s)).toContain(PUDDLE);
	s.biz = { kind: 'poo', t: 1.0, done: false };
	const straining = paint(s).length;
	s.biz = { kind: 'poo', t: 2.3, done: true };
	expect(paint(s).length).toBeGreaterThan(straining); // додалася купка
});

test('Persyk shows a warning first, then herself; prints are drawn', () => {
	const s = newGame(211);
	s.cat = { x: 40, y: -10, warn: 0.6, hit: false };
	expect(colors(s)).not.toContain(GINGER);
	s.cat = { x: 40, y: 60, warn: 0, hit: false };
	expect(colors(s)).toContain(GINGER);
	s.prints.push({ k: 'pee', x: 30, y: 180 });
	expect(colors(s)).toContain(PUDDLE);
});
