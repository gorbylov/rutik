<script lang="ts">
	// Міні-гра «Не їж жовтий сніг» на весь екран; екран перенесено з docs/prototype/snow-game.html.
	import { onMount } from 'svelte';
	import { W, newGame, step, resume, needsButton, galY, type GameEvent, type GameState } from '../game/core';
	import { drawGame } from '../game/render';
	import { createSound, type Sfx } from '../game/sound';
	import { TITLE, RULES, PHRASES, verdict, summary } from '../game/text';
	import { SNOW } from '../game/sprites';
	import { loadScores, saveScore, type Scores } from '../client/scores';

	let { onclose }: { onclose: () => void } = $props();

	type Mode = 'start' | 'play' | 'over';
	type Result = { score: number; saved: number; pee: number; poo: number };

	const sound = createSound();
	const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
	const pick = (list: readonly string[]) => list[Math.floor(Math.random() * list.length)];

	// Стан гри змінює ядро щокадру, тому він звичайна змінна; у $state лише те, що видно в HUD і панелях.
	let s: GameState = newGame(160);
	let scale = 4;
	let paused = $state(false);
	let mode: Mode = $state('start');
	let score = $state(0);
	let lives = $state(3);
	let obedient = $state(false);
	let button: 'go' | 'clean' | null = $state(null);
	let bubbleText = $state('');
	let bubbleOn = $state(false);
	let soundOn = $state(sound.on);
	let result: Result | null = $state(null);
	// undefined: ще чекаємо відповіді; null: немає зв'язку
	let startScores: Scores | null | undefined = $state();
	let overScores: Scores | null | undefined = $state();

	let root: HTMLDivElement;
	let stage: HTMLDivElement;
	let canvas: HTMLCanvasElement;
	let bubble: HTMLDivElement;
	let scoreEl: HTMLDivElement;
	let g: CanvasRenderingContext2D | null = null;

	let bubbleT = 0,
		sitSay = 0,
		sitLine = 0,
		ending = false, // ядро може дати 'over' двічі за кадр; кінець партії лише один
		overTimer: ReturnType<typeof setTimeout> | undefined,
		gameNo = 0; // відповіді збереження від попередньої партії ігноруємо

	function resize() {
		const w = Math.min(window.innerWidth, 480),
			h = window.innerHeight;
		scale = Math.max(2, Math.floor(w / W));
		s.h = Math.ceil(h / scale);
		canvas.width = W;
		canvas.height = s.h;
		canvas.style.width = W * scale + 'px';
		canvas.style.height = s.h * scale + 'px';
		stage.style.width = W * scale + 'px';
		if (g) g.imageSmoothingEnabled = false;
	}

	function say(text: string, secs = 1.1) {
		bubbleText = text;
		bubbleOn = true;
		bubbleT = secs;
	}

	// перезапуск CSS-анімації: зняти клас, примусити перерахунок, поставити знову
	function restart(el: HTMLElement, cls: string) {
		el.classList.remove(cls);
		void el.offsetWidth;
		el.classList.add(cls);
	}
	const jolt = () => restart(stage, 'shake');
	const buzz = (ms: number) => {
		if ('vibrate' in navigator) navigator.vibrate(ms);
	};
	const play = (name: Sfx) => sound.play(name);

	function hud() {
		score = s.score;
		lives = s.lives;
		obedient = s.obey > 0 && mode === 'play';
		button = mode === 'play' ? needsButton(s) : null;
	}

	function handle(ev: GameEvent) {
		if (ev === 'crunch') { play('crunch'); restart(scoreEl, 'pop'); }
		else if (ev === 'yuck') { play('yuck'); say(pick(PHRASES.yuck)); jolt(); buzz(60); }
		else if (ev === 'treat') { play('treat'); say(pick(PHRASES.treat)); }
		else if (ev === 'persyk') { play('cat'); say(pick(PHRASES.persyk), 0.9); }
		else if (ev === 'cathit') { play('yuck'); say(pick(PHRASES.cat), 1.4); jolt(); buzz(60); }
		else if (ev === 'sit') { play('sit'); sitLine = 0; sitSay = 2.6; say(PHRASES.sit[0], 2); jolt(); buzz(30); }
		else if (ev === 'pee') { play('sit'); say(pick(PHRASES.pee), 1.8); }
		else if (ev === 'peedone') { play('treat'); say(pick(PHRASES.peedone), 1.2); }
		else if (ev === 'poo') { play('sit'); say(pick(PHRASES.poo), 1.8); }
		else if (ev === 'poodone') { play('treat'); say(pick(PHRASES.poodone), 2.5); }
		else if (ev === 'cleaned') { play('go'); say(pick(PHRASES.cleaned), 0.9); }
		else if (ev === 'go') { play('go'); bubbleOn = false; }
		else if (ev === 'over' && !ending) { ending = true; play('over'); overTimer = setTimeout(gameOver, 700); }
	}

	function show(m: Mode) {
		mode = m;
		hud();
	}

	function start() {
		sound.unlock(); // це дотик користувача: на iOS саме він будить аудіо
		clearTimeout(overTimer);
		gameNo++;
		ending = false;
		s = newGame(s.h);
		bubbleOn = false;
		show('play');
	}

	async function gameOver() {
		if (mode !== 'play') return;
		const no = gameNo;
		result = { score: s.score, saved: s.saved, pee: s.pee, poo: s.poo };
		overScores = undefined;
		show('over');
		const saved = await saveScore(fetch, result.score);
		if (no !== gameNo) return;
		overScores = saved;
		if (saved?.newBest) play('record');
	}

	function goOn() {
		resume(s);
		s.events.splice(0).forEach(handle);
		hud();
	}

	function toggleSound() {
		soundOn = sound.toggle();
	}

	// Блокування прокрутки знімається окремо від решти монтування: закриття гри завжди прибирає клас.
	$effect(() => {
		document.body.classList.add('playing');
		return () => document.body.classList.remove('playing');
	});

	onMount(() => {
		g = canvas.getContext('2d');
		resize();
		s = newGame(s.h);
		show('start');
		loadScores(fetch).then((r) => (startScores = r));

		let raf = 0,
			last = performance.now();
		function frame(ms: number) {
			raf = requestAnimationFrame(frame);
			const dt = Math.min(0.05, Math.max(0, (ms - last) / 1000) || 0);
			last = ms;
			if (mode === 'play' && !paused) {
				step(s, dt, Math.random);
				s.events.splice(0).forEach(handle);
				hud();
			} else if (mode === 'start' && !paused) {
				s.scroll += 20 * dt; // тло повільно пливе під початковим екраном
			}
			if (mode === 'play' && !paused && s.sit && (sitSay -= dt) <= 0) {
				// поки сидить, Світлана питає далі, щоразу інакше
				let n;
				do {
					n = 1 + Math.floor(Math.random() * (PHRASES.sit.length - 1));
				} while (n === sitLine);
				sitLine = n;
				sitSay = 2.6;
				say(PHRASES.sit[n], 2);
			}
			if (bubbleT > 0 && (bubbleT -= dt) <= 0) bubbleOn = false;
			bubble.style.left = clamp(s.gx, 22, W - 22) * scale + 'px';
			bubble.style.top = (galY(s) - 13) * scale + 'px';
			if (g) drawGame(g, s);
		}
		raf = requestAnimationFrame(frame);

		// керування: Світлана йде туди, де палець; палець тримаємо нижче за героїв
		function point(e: PointerEvent) {
			if (mode !== 'play') return;
			const r = canvas.getBoundingClientRect();
			s.tx = clamp((e.clientX - r.left) / scale, 8, W - 8);
		}
		function onDown(e: PointerEvent) {
			if (paused) {
				paused = false;
				last = performance.now();
				return;
			}
			// Дотик по кнопці не веде Світлану: делегування подій Svelte 5 робить stopPropagation марним.
			if ((e.target as Element).closest('button')) return;
			try {
				stage.setPointerCapture(e.pointerId);
			} catch {
				/* захоплення не критичне */
			}
			point(e);
		}
		function onMove(e: PointerEvent) {
			if (e.pointerType === 'mouse' || e.buttons || e.pressure > 0) point(e);
		}
		const noMenu = (e: Event) => e.preventDefault();
		function noScroll(e: TouchEvent) {
			if (!(e.target as Element).closest('.panel')) e.preventDefault();
		}
		function onVisibility() {
			if (document.hidden && mode === 'play') paused = true;
		}

		stage.addEventListener('pointerdown', onDown);
		stage.addEventListener('pointermove', onMove);
		root.addEventListener('contextmenu', noMenu);
		document.addEventListener('touchmove', noScroll, { passive: false });
		document.addEventListener('visibilitychange', onVisibility);
		window.addEventListener('resize', resize);

		return () => {
			cancelAnimationFrame(raf);
			clearTimeout(overTimer);
			gameNo++;
			stage.removeEventListener('pointerdown', onDown);
			stage.removeEventListener('pointermove', onMove);
			root.removeEventListener('contextmenu', noMenu);
			document.removeEventListener('touchmove', noScroll);
			document.removeEventListener('visibilitychange', onVisibility);
			window.removeEventListener('resize', resize);
		};
	});
</script>

{#snippet table(rows: Scores['rows'])}
	<div class="table">
		{#each rows as row, i (i)}
			<div class="row" class:me={row.me}>
				<span>{row.name}{row.me ? ' (ви)' : ''}</span><b>{row.best}</b>
			</div>
		{:else}
			<p class="row muted">Рекордів ще немає</p>
		{/each}
	</div>
{/snippet}

<div class="game" style="--snow: {SNOW}" bind:this={root}>
	<div class="stage" bind:this={stage}>
		<canvas bind:this={canvas} width="90" height="160"></canvas>

		<div class="hud">
			<div class="score" bind:this={scoreEl}><small class="label">сніг</small><span>{score}</span></div>
			<div class="lives" aria-label="Життя">
				{#each [0, 1, 2] as i (i)}<span class:gone={i >= lives}>🪥</span>{/each}
			</div>
			<button type="button" class="ib" aria-label="Звук" onclick={toggleSound}>{soundOn ? '🔊' : '🔇'}</button>
			<button type="button" class="ib" aria-label="Закрити гру" onclick={onclose}>✕</button>
		</div>
		{#if obedient}<div class="chip label">Слухняна собака</div>{/if}
		<div class="bubble action" class:on={bubbleOn} bind:this={bubble}>{bubbleText}</div>

		{#if mode === 'start'}
			<div class="panel">
				<h2 class="title">{TITLE}</h2>
				<p>{RULES}</p>
				{#if startScores}
					<div>
						<div class="label muted">Рекорди</div>
						{@render table(startScores.rows)}
					</div>
				{/if}
				<button type="button" class="btn btn-primary action" onclick={start}>Гуляти</button>
			</div>
		{:else if mode === 'over' && result}
			<div class="panel">
				<div>
					<div class="label muted">З'їдено чистого снігу</div>
					<div class="time">{result.score}</div>
				</div>
				<p>{summary(result)}</p>
				<p class="action">{verdict(result.score)}</p>
				{#if overScores?.newBest}<p class="new">Новий рекорд!</p>{/if}
				{#if overScores}
					{@render table(overScores.rows)}
				{:else if overScores === null}
					<p class="muted">Рекорд не збережено: немає зв'язку</p>
				{/if}
				<button type="button" class="btn btn-primary action" onclick={start}>Ще раз</button>
				<button type="button" class="btn btn-block action" onclick={onclose}>Досить</button>
			</div>
		{/if}

		{#if button}
			<button type="button" class="gobtn" onpointerdown={goOn}>
				{button === 'clean' ? 'Прибрати за Рутік' : 'Рутік, ходім-ходім'}
			</button>
		{/if}

		{#if paused}<div class="pause action">Пауза.<br />Торкніться, щоб продовжити</div>{/if}
	</div>
</div>

<style>
	:global(body.playing) { overflow: hidden; position: fixed; inset: 0; overscroll-behavior: none; }

	.game { position: fixed; inset: 0; z-index: 1000; background: var(--snow); touch-action: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
	.stage { position: relative; height: 100%; margin: 0 auto; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; }
	.stage canvas { display: block; image-rendering: pixelated; image-rendering: crisp-edges; }
	.stage:global(.shake) canvas { animation: shake 0.3s steps(3); }
	@keyframes shake { 25% { transform: translate(-4px, 2px); } 50% { transform: translate(4px, -2px); } 75% { transform: translate(-2px, -2px); } }

	.hud { position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center; gap: var(--space-2); padding: calc(var(--space-2) + env(safe-area-inset-top)) var(--space-2) var(--space-2) var(--space-3); pointer-events: none; }
	.hud > * { pointer-events: auto; }
	.score { font: 700 24px/30px var(--font-display); font-variant-numeric: tabular-nums; background: var(--cone); color: var(--on-cone); border-radius: var(--radius-pill); padding: 6px var(--space-4); display: flex; gap: var(--space-2); align-items: center; }
	.score small { color: var(--on-cone-muted); }
	.score:global(.pop) { animation: pop 0.18s steps(2); }
	@keyframes pop { 50% { transform: scale(1.15); } }
	.lives { font-size: 22px; letter-spacing: 2px; margin-right: auto; }
	.lives span { transition: opacity 0.2s; }
	.lives .gone { opacity: 0.2; filter: grayscale(1); }
	.ib { width: var(--tap-min); height: var(--tap-min); border-radius: 50%; border: 2px solid var(--control-border); background: var(--ground); font-size: 20px; cursor: pointer; display: grid; place-items: center; padding: 0; }
	.ib:active { background: var(--line); }

	.bubble { position: absolute; transform: translate(-50%, -100%); background: var(--surface); border: 3px solid var(--ink); border-radius: 12px; padding: var(--space-1) var(--space-3); white-space: nowrap; pointer-events: none; opacity: 0; }
	.bubble.on { opacity: 1; }
	.bubble::after { content: ''; position: absolute; left: 50%; bottom: -9px; width: 12px; height: 12px; background: var(--surface); border-right: 3px solid var(--ink); border-bottom: 3px solid var(--ink); transform: translateX(-50%) rotate(45deg); }
	.chip { position: absolute; left: 50%; top: calc(72px + env(safe-area-inset-top)); transform: translateX(-50%); background: var(--leaf); color: var(--surface); border-radius: var(--radius-pill); padding: var(--space-1) var(--space-4); white-space: nowrap; }

	.panel { position: absolute; left: var(--space-4); right: var(--space-4); top: 50%; transform: translateY(-50%); background: var(--surface); border-radius: var(--radius-lg); padding: var(--space-6); display: flex; flex-direction: column; gap: var(--space-4); border: 3px solid var(--ink); max-height: calc(100% - 96px); overflow: auto; }
	.panel h2 { margin: 0; }
	.table { border-top: 1px solid var(--line); }
	.row { display: flex; justify-content: space-between; gap: var(--space-3); padding: var(--space-3) 0; border-bottom: 1px solid var(--line); }
	.row b { font-weight: 600; font-variant-numeric: tabular-nums; }
	.row.me { font-weight: 600; }
	.new { color: var(--leaf); font-weight: 600; }

	.gobtn { position: absolute; left: var(--space-4); right: var(--space-4); bottom: calc(20px + env(safe-area-inset-bottom)); min-height: 72px; border: 3px solid var(--ink); border-radius: var(--radius-pill); background: var(--petal); color: var(--on-petal); font: 600 20px/26px var(--font-display); cursor: pointer; animation: nudge 0.5s steps(2) infinite; }
	.gobtn:active { background: var(--petal-pressed); }
	@keyframes nudge { 50% { transform: translateY(-4px); } }
	.pause { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--snow) 85%, transparent); text-align: center; padding: var(--space-6); }
</style>
