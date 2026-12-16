// Малювання кадру гри на canvas, перенесене з docs/prototype/snow-game.html.
import { W, dogY, galY, type GameState } from './core';
import { BOOT_COLOR, LEASH_COLOR, PAL, PAW_COLOR, PUDDLE_COLOR, PUDDLE_DARK, SNOW, SNOW_SHADE, SPR, type SpriteName } from './sprites';

export type Painter = Pick<CanvasRenderingContext2D, 'fillStyle' | 'fillRect'>;

function spr(g: Painter, name: SpriteName, cx: number, cy: number) {
	const rows = SPR[name],
		x0 = Math.round(cx - rows[0].length / 2),
		y0 = Math.round(cy - rows.length / 2);
	for (let j = 0; j < rows.length; j++) {
		const row = rows[j];
		for (let i = 0; i < row.length; i++) {
			const ch = row[i];
			if (ch !== '.') {
				g.fillStyle = PAL[ch];
				g.fillRect(x0 + i, y0 + j, 1, 1);
			}
		}
	}
}

function line(g: Painter, x1: number, y1: number, x2: number, y2: number, color: string) {
	g.fillStyle = color;
	const n = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1))));
	for (let i = 0; i <= n; i++) g.fillRect(Math.round(x1 + ((x2 - x1) * i) / n), Math.round(y1 + ((y2 - y1) * i) / n), 1, 1);
}

export function drawGame(g: Painter, s: GameState) {
	const H = s.h;
	g.fillStyle = SNOW;
	g.fillRect(0, 0, W, H);
	g.fillStyle = SNOW_SHADE;
	for (let i = 0; i < 46; i++) g.fillRect((i * 37) % W, Math.floor((i * 53 + s.scroll) % (H + 6)) - 3, i % 5 ? 1 : 2, 1);
	g.fillStyle = PAL.W;
	for (let i = 0; i < 24; i++) g.fillRect((i * 61 + 11) % W, Math.floor((i * 97 + s.scroll) % (H + 6)) - 3, 1, 1);
	for (const p of s.prints) {
		const x = Math.round(p.x),
			y = Math.round(p.y);
		if (p.k === 'pee') {
			g.fillStyle = PUDDLE_COLOR;
			g.fillRect(x - 3, y - 1, 7, 5);
			g.fillRect(x - 4, y, 9, 3);
			g.fillStyle = PUDDLE_DARK;
			g.fillRect(x - 2, y, 4, 2);
		} else if (p.k === 'paw') {
			g.fillStyle = PAW_COLOR;
			g.fillRect(x - 1, y, 1, 1);
			g.fillRect(x + 1, y, 1, 1);
			g.fillRect(x - 1, y + 1, 3, 2); // два пальчики й подушечка
		} else {
			g.fillStyle = BOOT_COLOR;
			g.fillRect(x, y, 2, 3);
			g.fillRect(x, y + 4, 2, 1); // підошва й каблук
		}
	}

	for (const it of s.items) spr(g, it.type, it.x, it.y);

	const f = Math.floor(s.scroll / 6) % 2 === 0,
		dy = dogY(s),
		gy = galY(s);

	if (s.biz) {
		// присіла спиною до нас; пісь: під нею росте жовта калюжка, как: тужиться, потім з'являється купка
		const T = s.biz.t,
			poo = s.biz.kind === 'poo',
			dx = Math.round(s.dogX);
		if (!poo && T > 0.5) {
			const w = Math.min(9, 1 + Math.floor((T - 0.5) * 6));
			g.fillStyle = PUDDLE_COLOR;
			g.fillRect(dx - (w >> 1), dy + 9, w, 3);
		}
		if (poo && T > 1.5) spr(g, 'poo', s.dogX, dy + 14);
		line(g, s.gx + 6, gy + 2, s.dogX, dy, LEASH_COLOR);
		spr(g, 'squat', s.dogX + (poo && T < 1.5 && Math.floor(T * 8) % 2 ? 1 : 0), dy + 3 - (s.biz.done ? 4 : 0));
	} else if (s.sit) {
		// гальмує (сніг з-під лап) → розвертається мордою до нас → сідає → роззирається
		const T = s.sitT;
		if (T < 0.14) {
			line(g, s.gx + 6, gy + 2, s.dogX, dy - 3, LEASH_COLOR);
			spr(g, 'dogA', s.dogX, dy + 1);
			g.fillStyle = PAL.W;
			const k = Math.round(T * 40);
			g.fillRect(Math.round(s.dogX) - 9 - k, dy + 8, 2, 2);
			g.fillRect(Math.round(s.dogX) + 8 + k, dy + 8, 2, 2);
			g.fillRect(Math.round(s.dogX) - 7 - k, dy + 11, 2, 1);
			g.fillRect(Math.round(s.dogX) + 6 + k, dy + 11, 2, 1);
		} else if (T < 0.34) {
			line(g, s.gx + 6, gy + 2, s.dogX, dy, LEASH_COLOR);
			spr(g, 'turn', s.dogX, dy - 1);
		} else {
			const c = (T - 0.34) % 4.2;
			let pose: SpriteName = 'sitC';
			if (c >= 0.6 && c < 1.4) pose = 'sitL';
			else if (c >= 1.65 && c < 1.8) pose = 'sitBlink';
			else if (c >= 2.0 && c < 2.8) pose = 'sitR';
			else if (c >= 3.2 && c < 4.0) pose = 'sitTongue';
			line(g, s.gx + 6, gy + 2, s.dogX, dy + 1, LEASH_COLOR);
			spr(g, pose, s.dogX, dy + (T < 0.42 ? -2 : 0));
		}
	} else {
		line(g, s.gx + 6, gy + 2, s.dogX, dy - 3, LEASH_COLOR);
		spr(g, f ? 'dogA' : 'dogB', s.dogX, dy);
		if (s.obey > 0) spr(g, 'halo', s.dogX, dy - 14);
	}
	spr(g, s.sit || s.biz ? 'galA' : f ? 'galA' : 'galB', s.gx, gy);

	if (s.cat) {
		if (s.cat.warn > 0) {
			if (Math.floor(s.cat.warn * 10) % 2 === 0) spr(g, 'bang', s.cat.x, 24);
		} else spr(g, Math.floor(s.cat.y / 5) % 2 ? 'persykA' : 'persykB', s.cat.x, s.cat.y);
	}
}
