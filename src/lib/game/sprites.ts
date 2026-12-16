// Спрайти гри: піксельні картинки рядками, літера — ключ кольору з PAL, крапка — прозорий піксель.
export const SNOW = '#dfeaf3';
export const LEASH_COLOR = '#9a2a17';

export const PAL: Record<string, string> = {
	k: '#3b2417',
	// Рутік: кремова шерсть, сіро-бурі вуха, темна морда, блакитний нашийник (як на логотипі)
	f: '#ecc995', F: '#d2a468', E: '#8a7868', e: '#5e4f45', B: '#5bb4d8', w: '#fff6e6', m: '#5a5552', n: '#1d1512', r: '#d9506a',
	// Світлана: біла шапка з помпоном, довге каштанове волосся, малинове пальто кльош, жовтий шарф
	P: '#ffffff', h: '#fff6e6', H: '#e6d6c0', a: '#7a4520', A: '#a8642e', c: '#c2356b', C: '#8f2450', y: '#f5b800', s: '#f0c9a0', b: '#2a1810',
	// предмети
	W: '#ffffff', u: '#a9c0d6', Y: '#f5b800', Z: '#d97a00', p: '#7a4520', q: '#3b2417', t: '#a8642e',
	o: '#e0a860', O: '#a8743a', d: '#f5b800',
	// Персик: руда пухнаста рудо-біла кішка
	R: '#e8862a', S: '#b85a12', v: '#3f6b2a'
};

const DOG_TOP = ['...........kk..', '.kkk......kEEk.', '.kEEkk...kEeEk.', '.kEeEkkkkkEeEk.', '..kEkfffffkEk..'];
// Рутік довголапа: короткий тулуб, довгі тонкі лапи
const DOG_BACK = [...DOG_TOP, '...kfffffffk...', '...kBBBBBBBk...', '..kfffffffffk..', '..kfffFFFfffk..', '..kfffFFFfffk..', '..kfffffffffk..',
	'..kffkkfkkffk..', '..kfk..f..kfk..', '..kfk..f..kfk..'];
const FACE = {
	c: ['...kfnfffnfk...', '...kffmmmffk...', '...kfmmnmmfk...', '...kffmmmffk...'],
	blink: ['...kfFfffFfk...', '...kffmmmffk...', '...kfmmnmmfk...', '...kffmmmffk...'],
	tongue: ['...kfnfffnfk...', '...kffmmmffk...', '...kfmmnmmfk...', '...kffmrmffk...'],
	l: ['...knfffnffk...', '...kfmmmfffk...', '...kmmnmmffk...', '...kfmmmfffk...'],
	r: ['...kffnfffnk...', '...kfffmmmfk...', '...kffmmnmmk...', '...kfffmmmfk...']
};
const DOG_TURN = [...DOG_TOP, '...kfffffffk...', ...FACE.c, '...kBBBBBBBk...', '..kfffwwwfffk..', '..kffwwwwwffk..', '..kfkkfffkkfk..',
	'..kfk.....kfk..', '..kfk.....kfk..', '..kfk.....kfk..', '..kfk.....kfk..', '..kfk.....kfk..', '..kkk.....kkk..'];
const DOG_SIT = (face: keyof typeof FACE) => [...DOG_TOP, '...kfffffffk...', ...FACE[face], '..kkBBBBBBBkk..', '..kffwwwwwffk..', '.kfffwwwwwfffk.',
	'.kffkfkwkfkffk.', 'kfffkfkwkfkfffk', 'kfffkfk.kfkfffk', 'kfffkfk.kfkfffk', 'kffkkfk.kfkkffk', '.kkkkkk.kkkkkk.'];
const GAL = ['......kkk......', '.....kPPPk.....', '.....kPPPk.....', '....khhhhhk....', '...khhhhhhhk...', '...khhhhhhhk...', '...kHHHHHHHk...',
	'...kaaaaaaak...', '..kyaaAaAaayk..', '.kccaaaaaaacck.', 'kcccaaAaAaaccck', 'kcckaaaaaaakcck', 'ksskcaaAaackssk', '.kk.kccccck.kk.',
	'....kccccck....', '...kccccccck...', '..kccccccccck..', '.kccccccccccck.', '.kCCCCCCCCCCCk.', '..kkkkkkkkkkk..', '....kbk.kbk....'];
const PERSYK = ['.kk.......kk.', 'kRRk.....kRRk', 'kRRRkkkkkRRRk', 'kRSRRSRSRRSRk', 'kRRRRRRRRRRRk', 'kRvRRwwwRRvRk', 'kRRRwwrwwRRRk',
	'.kRwwwwwwwRk.', 'kkRRwwwwwRRkk', 'kRRRRwwwRRRRk', 'kRSRRwwwRRSRk', 'kRRRRRwRRRRRk'];

export type SpriteName = 'dogA' | 'dogB' | 'squat' | 'turn' | 'sitC' | 'sitBlink' | 'sitTongue' | 'sitL' | 'sitR' | 'galA' | 'galB' | 'snow' | 'yellow' | 'poo' | 'treat' | 'persykA' | 'persykB' | 'bang' | 'halo';

export const SPR: Record<SpriteName, readonly string[]> = {
	dogA: [...DOG_BACK, '..kfk...f.kfk..', '..kfk.....kfk..', '..kfk.....kkk..', '..kfk..........', '..kkk..........'],
	dogB: [...DOG_BACK, '..kfk.f...kfk..', '..kfk.....kfk..', '..kkk.....kfk..', '..........kfk..', '..........kkk..'],
	squat: [...DOG_TOP, '...kfffffffk...', '...kBBBBBBBk...', '..kfffffffffk..', '..kfffFFFfffk..', '.kffffFFFffffk.', '.kfffffffffffk.',
		'kfffkkkfkkkfffk', 'kffk...f...kffk', 'kkkk.......kkkk'],
	turn: DOG_TURN,
	sitC: DOG_SIT('c'), sitBlink: DOG_SIT('blink'), sitTongue: DOG_SIT('tongue'), sitL: DOG_SIT('l'), sitR: DOG_SIT('r'),
	galA: [...GAL, '....kbk........'],
	galB: [...GAL, '........kbk....'],
	snow: ['....WWW....', '..WWWWWWW..', '.WWWWWWWWW.', 'WWWWWWWWWWW', 'uWWWWWWWWWu', '.uuuuuuuuu.'],
	yellow: ['....WWW....', '..WWYYWWW..', '.WYYYYYYWW.', 'WWYYZYYYYWW', 'uWWYYYYWWWu', '.uuuuuuuuu.'],
	poo: ['....p....', '...ppp...', '...ptp...', '..ppppp..', '.pptpppp.', 'ppppppppp', '.qqqqqqq.'],
	treat: ['oo.....oo', 'ooooooooo', 'OoooooooO', 'oo.....oo'],
	persykA: [...PERSYK, '.kwwk...kwwk.', '..kk.....kk..'],
	persykB: [...PERSYK, '..kwwk.kwwk..', '...kk...kk...'],
	bang: ['ZZ', 'ZZ', 'ZZ', 'ZZ', '..', 'ZZ'],
	halo: ['.ddddd.', 'd.....d', '.ddddd.']
};

// Кольори малювання поза спрайтами: фактура снігу, сліди, калюжка
export const SNOW_SHADE = '#cbdbe9';
export const PAW_COLOR = '#a9c0d6';
export const BOOT_COLOR = '#9db5cc';
export const PUDDLE_COLOR = '#f3d861';
export const PUDDLE_DARK = '#e6bd2a';
