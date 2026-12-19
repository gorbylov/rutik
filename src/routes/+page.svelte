<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import logo from '#lib/assets/rutik-round.webp';
	import { submitOutcome } from '#lib/client/addForm.ts';
	import { doubleTap } from '#lib/client/doubleTap.ts';
	import { refreshWhenReachable } from '#lib/client/refresh.ts';
	import AccidentSheet from '#lib/components/AccidentSheet.svelte';
	import DayCells from '#lib/components/DayCells.svelte';
	import EditSheet from '#lib/components/EditSheet.svelte';
	import HomeSwitch from '#lib/components/HomeSwitch.svelte';
	import PersonBadge from '#lib/components/PersonBadge.svelte';
	import PlacePicker from '#lib/components/PlacePicker.svelte';
	import ProfileMenu from '#lib/components/ProfileMenu.svelte';
	import Stepper from '#lib/components/Stepper.svelte';
	import type { AccidentView, WalkView } from '#lib/server/walks/view.ts';
	import { accidentLabel, placeInto, type Place } from '#lib/walks/accidents.ts';
	import { marks, sinceText } from '#lib/walks/format.ts';
	import { untrack, type Component } from 'svelte';
	import type { PageProps } from './$types';

	const DEFAULT_POO = 1;
	// «Вдома» зазвичай одна калюжа.
	const HOME_PEE = 1;
	const HOME_POO = 0;

	let { data }: PageProps = $props();

	// Звичне число пісів залежить від часу доби й приходить із сервера (data.defaultPee).
	let pee: number = $state(untrack(() => data.defaultPee));
	let shownDefault: number = untrack(() => data.defaultPee);
	let poo = $state(DEFAULT_POO);
	let home = $state(false);
	let place: Place = $state('floor');
	let editing: WalkView | null = $state(null);
	let editingAccident: AccidentView | null = $state(null);
	let freshAccidentId: number | null = $state(null);
	let now = $state(Date.now());
	let notice: { text: string; error: boolean } | null = $state(null);
	let freshId: number | null = $state(null);
	let busy = $state(false);
	let recordButton: HTMLButtonElement | undefined = $state();
	let noticeTimer: ReturnType<typeof setTimeout> | undefined;
	// Прихована гра: компонент вантажиться окремим шматком лише після подвійного дотику на логотипі.
	let playing = $state(false);
	let Game: Component<{ onclose: () => void }> | null = $state.raw(null);
	let loadingGame = false;
	const logoTap = doubleTap();

	// Запис неможливий: іде запит або в режимі «вдома» обидва лічильники на нулі.
	const blocked = $derived(busy || (home && pee + poo === 0));
	const late = $derived(now > Date.parse(data.nextAt));
	const sincePee = $derived(data.lastPeeAt ? sinceText(now - Date.parse(data.lastPeeAt)) : null);

	// Сторінка відкрита, а час доби змінився: якщо лічильник ніхто не чіпав, він переходить на нове звичне число.
	$effect(() => {
		const next = data.defaultPee;
		if (next === shownDefault) return;
		if (!untrack(() => home) && untrack(() => pee) === shownDefault) pee = next;
		shownDefault = next;
	});

	function toggleHome(on: boolean) {
		pee = on ? HOME_PEE : data.defaultPee;
		poo = on ? HOME_POO : DEFAULT_POO;
		place = 'floor';
	}

	async function onLogoClick(event: MouseEvent) {
		// Монотонний час події: зміна годинника назад не дасть хибного подвійного дотику.
		if (!logoTap(event.timeStamp) || playing || loadingGame) return;
		loadingGame = true;
		try {
			Game ??= (await import('#lib/components/SnowGame.svelte')).default;
			playing = true;
		} catch {
			// Немає зв'язку: нічого не показуємо, наступний подвійний дотик спробує знову.
		} finally {
			loadingGame = false;
		}
	}

	function show(text: string, error = false) {
		notice = { text, error };
		clearTimeout(noticeTimer);
		noticeTimer = setTimeout(() => (notice = null), 3500);
	}

	// Спершу перевіряємо, чи сервер відповідає: невдале оновлення даних замінило б застосунок сторінкою помилки.
	function reload() {
		void refreshWhenReachable({ fetchFn: fetch, invalidate: invalidateAll, goToLogin: () => location.assign('/login') });
	}

	function closeGame() {
		playing = false;
		// Фонове оновлення під час гри пропускалось: підтягуємо дані одразу після закриття.
		now = Date.now();
		reload();
	}

	// Час іде: раз на 30 секунд оновлюємо «N хв тому» й дані; при поверненні на вкладку одразу.
	$effect(() => {
		const refresh = () => {
			if (document.visibilityState !== 'visible') return;
			now = Date.now();
			if (!editing && !editingAccident && !playing) reload();
		};
		const timer = setInterval(refresh, 30_000);
		document.addEventListener('visibilitychange', refresh);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', refresh);
		};
	});
</script>

<div class="home">
	<div class="topbar">
		<div class="brand">
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<!-- Прихована великодка: входу з клавіатури навмисно немає. -->
			<span class="logo-round" onclick={onLogoClick}><img src={logo} alt="" width="72" height="72" /></span>
			<h1 class="title">Рутік</h1>
		</div>
		{#if data.user}<ProfileMenu user={data.user} />{/if}
	</div>

	<section class="hero" aria-label="Остання прогулянка">
		<div class="label">Остання прогулянка</div>
		{#if data.last}
			<div class="time">{data.last.time}</div>
			<div class="caption">{data.last.ago}, {data.last.userName}, {data.last.marksText}</div>
		{:else}
			<div class="title none">Ще не гуляли</div>
		{/if}
	</section>

	{#if data.turn}
		<div class="turn" class:is-mine={data.turn.mine && !late} class:is-late={late} role="status">
			<PersonBadge name={data.turn.name} mine={data.turn.mine} ground={!data.turn.mine} />
			<div class="turn-text">
				<div class="caption muted">{data.turn.when}, {late ? 'вже час' : `≈ ${data.turn.time}`}</div>
				<div class="action who">{data.turn.mine ? 'Твоя черга гуляти' : `Гуляє ${data.turn.name}`}</div>
			</div>
		</div>
	{/if}

	<p class="title" class:late>
		{#if sincePee}
			Малявка не пісяна<br />{sincePee}
		{:else}
			Малявка ще не пісяла
		{/if}
	</p>

	<section>
		<h2 class="label muted">Сьогодні {data.walkCount} з 3</h2>
		<DayCells cells={data.cells} {now} {freshId} onedit={(w) => (editing = w)} />
		{#if data.accidents.length}
			<div class="homes">
				{#each data.accidents as accident (accident.id)}
					<button type="button" class="home-chip label" class:fresh={accident.id === freshAccidentId} aria-label={accidentLabel(accident)} onclick={() => (editingAccident = accident)}>
						😤 {placeInto(accident.place)} {accident.time}
						<span>{marks(accident)}</span>
					</button>
				{/each}
			</div>
		{/if}
	</section>

	<form
		method="POST"
		action={home ? '?/accident' : '?/walk'}
		class="add"
		use:enhance={({ cancel }) => {
			// Кнопка лише позначена неактивною (aria-disabled), щоб не губити фокус; повторне надсилання зупиняємо тут.
			if (blocked) return cancel();
			busy = true;
			const wasHome = home;
			return async ({ result, update }) => {
				busy = false;
				const outcome = submitOutcome(wasHome, result);
				if (outcome.reset) {
					// Після запису перемикач завжди вимикається: наступний запис має бути прогулянкою.
					home = false;
					pee = data.defaultPee;
					poo = DEFAULT_POO;
					place = 'floor';
					const hadFocus = document.activeElement === recordButton;
					await update({ reset: false });
					now = Date.now();
					// Після успішної дії SvelteKit скидає фокус на початок сторінки; повертаємо його на кнопку.
					if (hadFocus) setTimeout(() => recordButton?.focus({ preventScroll: true }));
				}
				if (outcome.fresh === 'accident') freshAccidentId = data.accidents.at(-1)?.id ?? null;
				if (outcome.fresh === 'walk') freshId = data.cells.findLast((c) => c.kind === 'walk')?.walk.id ?? null;
				show(outcome.notice.text, outcome.notice.error);
			};
		}}
	>
		{#if home}
			<p class="action threat" role="status">Рутік, здамо тебе в притулок 😡</p>
			<PlacePicker bind:value={place} />
		{/if}
		<div class="steppers">
			<Stepper name="pee" emoji="💦" label="пісь" bind:value={pee} angry={home} />
			<Stepper name="poo" emoji="💩" label="как" bind:value={poo} angry={home} />
		</div>
		<div class="add-row">
			<!-- Поки йде запит, перемикач неактивний: відповідь скине форму, і вибір загубився б. -->
			<HomeSwitch bind:checked={home} disabled={busy} onchange={toggleHome} />
			<!-- Одна кнопка на обидва стани: фокус лишається на ній після запису. -->
			<button bind:this={recordButton} class="btn btn-primary action" class:is-angry={home} aria-disabled={blocked}>
				{#if home}<span class="face" aria-hidden="true">😤</span>Нашкодила вдома{:else}Рутік вигуляна{/if}
			</button>
		</div>
	</form>
</div>

<EditSheet bind:walk={editing} maxLocalInput={data.maxLocalInput} />
<AccidentSheet bind:accident={editingAccident} maxLocalInput={data.maxLocalInput} />

{#if playing && Game}<Game onclose={closeGame} />{/if}

{#if notice}
	<div class="toast body" class:is-error={notice.error} role="status">{notice.text}</div>
{/if}

<style>
	h1, h2 { margin: 0; }
	/* Головна вміщується на один екран: менші відступи, блок запису притиснутий донизу. */
	:global(main.column:has(> .home)) { padding-top: calc(env(safe-area-inset-top) + var(--space-3)); padding-bottom: calc(env(safe-area-inset-bottom) + var(--space-3)); }
	.home { flex: 1; display: flex; flex-direction: column; gap: var(--space-4); }
	.add { margin-top: auto; display: flex; flex-direction: column; gap: var(--space-2); }
	.add-row { display: flex; align-items: stretch; gap: var(--space-2); }
	.add-row .btn-primary { flex: 1; width: auto; padding: 0 var(--space-3); }
	.btn-primary.is-angry { background: var(--danger); color: var(--on-cone); }
	.threat { color: var(--danger); }
	/* Обличчя хитається один раз, коли з'являється, тобто в момент увімкнення перемикача. */
	.face { display: inline-block; font-size: 24px; line-height: 1; margin-right: var(--space-2); transform-origin: 50% 80%; animation: huff 600ms ease-in-out 2; }
	@keyframes huff { 0%, 100% { transform: rotate(0) scale(1); } 25% { transform: rotate(-12deg) scale(1.15); } 75% { transform: rotate(12deg) scale(1.15); } }
	.homes { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-2); }
	/* Видима висота 36px, зона дотику 48px. */
	.home-chip::before { content: ''; position: absolute; inset: -8px 0; }
	.home-chip { position: relative; display: inline-flex; align-items: center; gap: var(--space-2); min-height: 36px; padding: 0 var(--space-3); border-radius: var(--radius-pill); border: 2px solid var(--danger); background: none; color: var(--danger); cursor: pointer; }
	.home-chip.fresh { animation: appear 150ms ease-out; }
	@keyframes appear { from { opacity: 0; transform: translateY(-4px); } }
	@media (prefers-reduced-motion: reduce) { .face, .home-chip.fresh { animation: none; } }
	.turn { display: flex; align-items: center; gap: var(--space-3); background: var(--surface); border-radius: var(--radius-md); padding: var(--space-1) var(--space-3); }
	.turn.is-mine { background: none; border: 2px solid var(--ink); padding: calc(var(--space-1) - 2px) calc(var(--space-3) - 2px); }
	.turn.is-late { border: 2px solid var(--late); padding: calc(var(--space-1) - 2px) calc(var(--space-3) - 2px); }
	.turn.is-late .who { color: var(--late); }
	.turn-text { min-width: 0; }
	.turn-text > div { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.brand { display: flex; align-items: center; gap: var(--space-3); }
	.logo-round { width: 72px; height: 72px; flex: none; border-radius: 50%; overflow: hidden; touch-action: manipulation; -webkit-user-select: none; user-select: none; }
	.logo-round img { display: block; width: 100%; height: 100%; }
	.hero { background: var(--cone); color: var(--on-cone); border-radius: var(--radius-lg); padding: var(--space-4) var(--space-6); }
	.hero .label, .hero .caption { color: var(--on-cone-muted); }
	.hero .time { margin: var(--space-2) 0; }
	.hero .none { margin-top: var(--space-2); }
	/* Сповіщення вгорі: внизу воно закривало б кнопку запису. */
	.toast { position: fixed; z-index: 10; left: 50%; top: calc(env(safe-area-inset-top) + var(--space-2)); transform: translateX(-50%); width: calc(100% - 2 * var(--space-4)); max-width: calc(480px - 2 * var(--space-4)); background: var(--surface); border: 2px solid var(--leaf); color: var(--leaf); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); }
	.toast.is-error { border-color: var(--danger); color: var(--danger); }
</style>
