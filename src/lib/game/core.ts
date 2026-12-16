// Правила гри без DOM, перенесені з docs/prototype/snow-game.html.
export const W = 90, // логічна ширина поля
	LEASH = 22, // на скільки Рутік може відстати від Світлани
	MAX_DT = 0.05;

export type ItemType = 'snow' | 'yellow' | 'poo' | 'treat';
export type GameEvent =
	| 'crunch'
	| 'yuck'
	| 'treat'
	| 'persyk'
	| 'cathit'
	| 'sit'
	| 'go'
	| 'pee'
	| 'peedone'
	| 'poo'
	| 'poodone'
	| 'cleaned'
	| 'over';
export type Item = { type: ItemType; x: number; y: number; seen: boolean; gone?: boolean };
export type Print = { k: 'paw' | 'boot' | 'pee'; x: number; y: number };
export type GameState = {
	h: number; // логічна висота поля
	t: number;
	score: number;
	lives: number;
	saved: number;
	pee: number;
	poo: number;
	gx: number;
	tx: number;
	dogX: number;
	items: Item[];
	dist: number;
	nextGap: number;
	scroll: number;
	prints: Print[];
	printDist: number;
	stepDist: number;
	stepN: number;
	obey: number;
	cat: { x: number; y: number; warn: number; hit: boolean } | null;
	nextCat: number;
	sit: boolean;
	sitT: number;
	nextSit: number;
	biz: { kind: 'pee' | 'poo'; t: number; done: boolean } | null;
	over: boolean;
	events: GameEvent[];
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// Низ екрана лишається вільним під великий палець і кнопку «Рутік, ходім-ходім».
export const galY = (s: GameState) => s.h - 50;
export const dogY = (s: GameState) => s.h - 88;
export const speedAt = (t: number) => Math.min(125, 42 + 1.1 * t); // поле розганяється безперервно

export function newGame(h: number): GameState {
	return {
		h, t: 0, score: 0, lives: 3, saved: 0, gx: 45, tx: 45, dogX: 45, items: [], dist: 0, nextGap: 34,
		scroll: 0, prints: [], printDist: 0, stepDist: 0, stepN: 0, obey: 0, cat: null, nextCat: 10,
		sit: false, sitT: 0, nextSit: 8, biz: null, pee: 0, poo: 0, over: false, events: []
	};
}

function spawn(s: GameState, rnd: () => number) {
	const r = rnd(),
		bad = Math.min(0.55, 0.3 + s.t * 0.003);
	let type: ItemType = 'snow';
	if (r < 0.05) type = 'treat';
	else if (r < 0.05 + bad) type = rnd() < 0.5 ? 'yellow' : 'poo';
	s.items.push({ type, x: 9 + rnd() * (W - 18), y: -6, seen: false });
}

const isBad = (t: ItemType) => t === 'yellow' || t === 'poo';

// Кнопка, яку треба натиснути, щоб гра пішла далі.
export function needsButton(s: GameState): 'go' | 'clean' | null {
	if (s.sit) return 'go';
	if (s.biz?.done) return 'clean';
	return null;
}

export function resume(s: GameState) {
	if (s.sit) {
		s.sit = false;
		s.events.push('go');
	} else if (s.biz && s.biz.done) {
		s.biz = null; // прибрали за Рутік
		s.poo++;
		s.events.push('cleaned');
	}
}

export function step(s: GameState, dt: number, rnd: () => number) {
	if (s.over) return;
	dt = Math.min(dt, MAX_DT);
	const dy = dogY(s);

	// Світлана йде за пальцем майже миттєво
	const d = s.tx - s.gx;
	s.gx = clamp(s.gx + Math.sign(d) * Math.min(Math.abs(d), 260 * dt), 8, W - 8);

	// Рутік сіла: поле стоїть, час не йде, тож темп після «ходім» той самий
	if (s.sit) {
		s.sitT += dt;
		s.gx = clamp(s.gx, s.dogX - LEASH, s.dogX + LEASH);
		return;
	}
	// Рутік присіла у справах: так само все стоїть. Пісь минає саме, как треба прибрати кнопкою.
	if (s.biz) {
		s.biz.t += dt;
		s.gx = clamp(s.gx, s.dogX - LEASH, s.dogX + LEASH);
		if (s.biz.t >= 2.2 && !s.biz.done) {
			if (s.biz.kind === 'pee') {
				s.prints.push({ k: 'pee', x: s.dogX, y: dy + 9 });
				s.pee++;
				s.biz = null;
				s.events.push('peedone');
			} else {
				s.biz.done = true;
				s.events.push('poodone');
			}
		}
		return;
	}

	s.t += dt;
	const v = speedAt(s.t);
	s.scroll += v * dt;
	s.dist += v * dt;
	s.printDist += v * dt;
	s.stepDist += v * dt;
	if (s.dist >= s.nextGap) {
		s.dist = 0;
		s.nextGap = 30 + rnd() * 14;
		spawn(s, rnd);
	}
	for (const it of s.items) it.y += v * dt;
	for (const p of s.prints) p.y += v * dt;
	if (s.printDist > 6) {
		s.printDist = 0;
		s.stepN++;
		s.prints.push({ k: 'paw', x: s.dogX + (s.stepN % 2 ? 4 : -4), y: dy + 12 });
	}
	if (s.stepDist > 9) {
		s.stepDist = 0;
		s.prints.push({ k: 'boot', x: s.gx + (s.stepN % 2 ? 2 : -3), y: galY(s) + 13 });
	}
	s.prints = s.prints.filter((p) => p.y < s.h + 4);

	// Персик: спершу знак оклику вгорі, потім вона мчить згори вниз швидше за поле
	if (s.cat) {
		const c = s.cat;
		if (c.warn > 0) c.warn -= dt;
		else c.y += (v + 95) * dt;
		if (!c.hit && Math.abs(c.x - s.dogX) < 10 && Math.abs(c.y - dy) < 11) {
			c.hit = true;
			s.lives--;
			s.events.push('cathit');
			if (s.lives <= 0) {
				s.over = true;
				s.events.push('over');
			}
		}
		if (c.y > s.h + 10) {
			s.cat = null;
			s.nextCat = 8 + rnd() * 8;
		}
	} else if ((s.nextCat -= dt) <= 0) {
		s.cat = { x: clamp(s.dogX + (rnd() - 0.5) * 16, 10, W - 10), y: -10, warn: 0.7, hit: false };
		s.events.push('persyk');
	}

	// Рутік іде туди, куди ведуть, із затримкою повідця; смакота лише трохи зносить її вбік
	if (s.obey > 0) s.obey -= dt;
	const maxPull = Math.min(16, 8 + s.t * 0.08);
	let pull = 0;
	{
		let best = Infinity;
		for (const it of s.items) {
			if (it.y > dy - 6 || it.y < dy - 60) continue;
			if (s.obey > 0 && isBad(it.type)) continue;
			const dist = Math.hypot(it.x - s.dogX, (it.y - dy) * 0.6);
			if (dist < best) {
				best = dist;
				pull = clamp(it.x - s.gx, -maxPull, maxPull);
			}
		}
	}
	s.dogX += (s.gx + pull - s.dogX) * (1 - Math.exp(-4.2 * dt));
	s.dogX = clamp(clamp(s.dogX, s.gx - LEASH, s.gx + LEASH), 8, W - 8);

	// їсть головою
	for (const it of s.items) {
		if (it.gone) continue;
		if (Math.abs(it.x - s.dogX) < 8.5 && Math.abs(it.y - (dy - 7)) < 5) {
			it.gone = true;
			if (it.type === 'snow') {
				s.score++;
				s.events.push('crunch');
			} else if (it.type === 'treat') {
				s.obey = 3;
				s.events.push('treat');
			} else {
				s.lives--;
				s.events.push('yuck');
				if (s.lives <= 0) {
					s.over = true;
					s.events.push('over');
				}
			}
		} else if (!it.seen && it.y > dy + 6) {
			it.seen = true;
			if (isBad(it.type)) s.saved++;
		}
	}
	s.items = s.items.filter((it) => !it.gone && it.y < s.h + 8);

	// раптом сідає
	if (!s.over && !s.cat && (s.nextSit -= dt) <= 0) {
		s.nextSit = 8 + rnd() * 8;
		const r = rnd();
		if (r < 0.45) {
			s.sit = true;
			s.sitT = 0;
			s.events.push('sit');
		} else {
			s.biz = { kind: r < 0.8 ? 'pee' : 'poo', t: 0, done: false };
			s.events.push(s.biz.kind);
		}
	}
}
