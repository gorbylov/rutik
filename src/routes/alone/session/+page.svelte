<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { LIVE_KEY, cancelExit, comeBack, expireExit, goOut, isStale, outSec, parseLive, startLive, type Live } from '#lib/training/live.ts';
	import { fmtClock, fmtDuration } from '#lib/training/format.ts';
	import { nextExit } from '#lib/training/session.ts';
	import { quipOut } from '#lib/training/texts.ts';
	import type { ExitResult } from '#lib/training/types.ts';
	import { onMount, tick } from 'svelte';
	import type { ActionData, PageProps } from './$types';

	type Summary = Extract<NonNullable<ActionData>, { probe: false }>['summary'];

	let { data }: PageProps = $props();
	let live = $state<Live | null>(null);
	let now = $state(Date.now());
	let saving = $state(false);
	let saveFailed = $state(false);
	let summary = $state<Summary | null>(null);
	let form: HTMLFormElement | undefined = $state();
	// Для кожного виходу вібрація лише раз; у сховище це не пишемо.
	let vibratedAt = -1;

	const CHIP = { calm: '', tense: 't', fail: 'f' } as const;
	const WORD = { С: 'спокій', Н: 'напруга', З: 'зрив' } as const;

	function persist(next: Live) {
		live = next;
		try {
			localStorage.setItem(LIVE_KEY, JSON.stringify(next));
		} catch {
			// Сховище недоступне: сесія просто не переживе перезавантаження.
		}
	}
	function clearStored() {
		try {
			localStorage.removeItem(LIVE_KEY);
		} catch {
			// Нічого не робимо.
		}
	}

	onMount(() => {
		let stored: Live | null = null;
		try {
			stored = parseLive(localStorage.getItem(LIVE_KEY));
		} catch {
			// Сховище недоступне: починаємо з нуля.
		}
		// Збережена сесія без виходів застаріває; довгий вихід скасовується.
		if (stored && isStale(stored, data)) stored = null;
		if (stored) stored = expireExit(stored, Date.now());
		let l = stored ?? startLive({ clientId: crypto.randomUUID(), stage: data.stage, probe: data.probe, base: data.base, target: data.target, now: Date.now() });
		if (l.probe && !l.out && !l.exits.length) l = goOut(l, Date.now());
		persist(l);
		const id = setInterval(() => (now = Date.now()), 250);
		return () => clearInterval(id);
	});

	const exits = $derived(live?.exits ?? []);
	const plan = $derived(live ? nextExit(live.base, live.target, live.exits) : { s: 0, why: '' });
	const sec = $derived(live ? outSec(live, now) : 0);
	const over = $derived(!!live?.out && !live.probe && sec >= live.out.goal);
	const rest = $derived(live && !live.out && live.restAt !== null ? Math.max(0, (now - live.restAt) / 1000) : 0);
	const lastFailed = $derived(exits.at(-1)?.r === 'fail');

	$effect(() => {
		if (live && over && vibratedAt !== live.exits.length) {
			vibratedAt = live.exits.length;
			navigator.vibrate?.(200);
		}
	});

	function out() {
		if (live) persist(goOut(live, Date.now()));
	}
	function back(result: ExitResult) {
		if (live) persist(comeBack(live, result, Date.now()));
	}
	async function backAndSave() {
		back('fail');
		await tick();
		form?.requestSubmit();
	}
	function cancelAll() {
		clearStored();
		goto('/alone');
	}
</script>

<svelte:head>
	<title>Сам удома · Рутік</title>
</svelte:head>

<div class="alone">
	{#if summary}
		{@const x = summary.session}
		<div class="topbar">
			<span class="action">Сесію записано</span>
			<span class="state s{x.state}" aria-label="Сесія: {WORD[x.state]}">{x.state}</span>
		</div>
		<div class="hero">
			<div class="label">Найдовший вдалий вихід</div>
			<div class="time">{fmtDuration(x.longest)}</div>
			<div class="caption">ціль етапу {fmtDuration(summary.target)}</div>
		</div>
		<div class="stats">
			<div><div class="caption muted">виходів</div><div class="action">{x.exits.length}</div></div>
			<div><div class="caption muted">зривів</div><div class="action" class:late={x.fails}>{x.fails}</div></div>
			<div><div class="caption muted">сесія</div><div class="action">{WORD[x.state]}</div></div>
		</div>
		<div class="exits grow">
			{#each x.exits as e}
				<span class="chip {CHIP[e.r]}">{fmtDuration(e.s)}{e.r === 'fail' ? ' ✕' : e.r === 'tense' ? ' · напр.' : ''}</span>
			{/each}
		</div>
		<p class="body">{summary.effect}</p>
		<p class="body quip">{summary.quip}</p>
		<div class="toast caption muted">
			{summary.partner ? `🔔 Сповіщення про сесію пішло в Slack: ${summary.partner} теж у курсі.` : '🔔 Сповіщення про сесію пішло в Slack.'}
		</div>
		<div class="foot"><a class="btn btn-primary action" href="/alone">Готово</a></div>
	{:else if live}
		<div class="topbar">
			<button class="link label" type="button" onclick={cancelAll}>Скасувати</button>
			<span class="action">{live.probe ? 'Пробний вихід' : `Сесія · етап ${live.stage}`}</span>
		</div>

		{#if live.out}
			<div class="clock grow" class:over>
				<div class="label muted">{live.probe ? 'Рутік сама вже' : `План: ${fmtDuration(live.out.goal)}`}</div>
				<div class="time">{fmtClock(sec)}</div>
				<div class="caption muted">
					{live.probe ? 'поверніться, щойно почнеться гавкіт' : over ? 'час вийшов: заходьте так, ніби нічого не сталося' : live.out.why}
				</div>
				<p class="body quip muted">{quipOut(exits.length)}</p>
			</div>
			<div class="foot">
				{#if live.probe}
					<button class="btn btn-primary action" type="button" disabled={saving} onclick={backAndSave}>Почала гавкати, повертаюся</button>
				{:else}
					<button class="btn btn-primary action" type="button" onclick={() => back('calm')}>Повернулися: спокійна</button>
					<div class="rate">
						<button class="btn label" type="button" onclick={() => back('tense')}>Напружена, без гавкоту</button>
						<button class="btn label bad" type="button" onclick={() => back('fail')}>Зрив: гавкіт, скавчання</button>
					</div>
					<button class="link label centered" type="button" onclick={() => live && persist(cancelExit(live))}>Скасувати цей вихід</button>
				{/if}
				<p class="caption muted centered">Таймер іде, навіть якщо згорнути застосунок і відкрити камеру.</p>
				{#if saveFailed}<p class="caption late centered" role="status">Не вдалося зберегти. Спробуйте ще раз.</p>{/if}
			</div>
		{:else if live.probe}
			<!-- Пробний вихід уже записаний у телефоні, але не надіслався. -->
			<div class="clock grow">
				<div class="label muted">Рутік сама вже</div>
				<div class="time">{fmtClock(exits[0]?.s ?? 0)}</div>
				<div class="caption muted">вимір зроблено, лишилося зберегти</div>
			</div>
			<div class="foot">
				{#if saveFailed}<p class="caption late centered" role="status">Не вдалося зберегти. Спробуйте ще раз.</p>{/if}
				<button class="btn btn-primary action" type="submit" form="save" disabled={saving}>Зберегти</button>
			</div>
		{:else}
			{#if exits.length}
				<div>
					<div class="label muted chips-title">Виходи сьогодні</div>
					<div class="exits">
						{#each exits as e}
							<span class="chip {CHIP[e.r]}">{fmtDuration(e.s)}{e.r === 'fail' ? ' ✕ зрив' : e.r === 'tense' ? ' · напружено' : ''}</span>
						{/each}
					</div>
				</div>
			{:else}
				<div>
					<div class="label muted">Перед початком</div>
					<ul class="body plain">
						<li>
							• {#if data.lastWalkToday}Прогулянка з нюханням була <span class="tag">{data.lastWalkToday}</span>{:else}Прогулянки сьогодні ще не було{/if}
						</li>
						<li>• Рутік на місці, вдома спокійно хвилин 10</li>
						<li>• Камера й білий шум увімкнені</li>
					</ul>
				</div>
			{/if}
			<div class="clock grow">
				<div class="label muted">{exits.length ? `Наступний вихід · № ${exits.length + 1}` : 'Перший вихід'}</div>
				<div class="time">{fmtDuration(plan.s)}</div>
				<div class="caption muted">{plan.why}</div>
				{#if exits.length}
					<p class="caption muted gap">пауза {fmtClock(rest)} · дайте 1–2 хв, поки розслабиться</p>
				{:else}
					<p class="body quip muted gap">Без прощань. Ви просто йдете нікуди.</p>
				{/if}
				{#if lastFailed}
					<p class="caption late gap-s">Останній вихід був зі зривом: закінчіть сесію легким і вдалим.</p>
				{/if}
			</div>
			<div class="foot">
				{#if saveFailed}<p class="caption late centered" role="status">Не вдалося зберегти. Спробуйте ще раз.</p>{/if}
				<button class="btn btn-primary action" type="button" onclick={out}>Я за дверима</button>
				{#if exits.length}
					<button class="btn btn-block action" type="submit" form="save" disabled={saving}>Завершити сесію</button>
				{/if}
			</div>
		{/if}

		<form
			id="save"
			class="hidden"
			method="POST"
			action="?/save"
			bind:this={form}
			use:enhance={({ cancel }) => {
				if (saving) return cancel();
				saving = true;
				saveFailed = false;
				return async ({ result }) => {
					try {
						if (result.type === 'redirect') {
							await goto(result.location);
						} else if (result.type === 'success' && result.data) {
							const d = result.data as { probe: boolean; summary?: Summary };
							clearStored();
							if (d.probe || !d.summary) await goto('/alone');
							else summary = d.summary;
						} else {
							// Стан лишається в телефоні: можна спробувати ще раз.
							saveFailed = true;
						}
					} finally {
						saving = false;
					}
				};
			}}
		>
			<input type="hidden" name="clientId" value={live.clientId} />
			<input type="hidden" name="stage" value={live.stage} />
			<input type="hidden" name="startedAt" value={live.startedAt} />
			<input type="hidden" name="exits" value={JSON.stringify(live.exits)} />
		</form>
	{/if}
</div>

<style>
	/* Висота колонки задана в app.css (.column:has(> .alone)), тож .grow справді стискається. */
	.alone { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: var(--space-3); }
	.topbar { min-height: var(--tap-min); flex: none; }
	.hidden { display: none; }
	.grow { flex: 1; min-height: 0; }
	.hero { flex: none; background: var(--cone); color: var(--on-cone); border-radius: var(--radius-lg); padding: var(--space-3) var(--space-4); }
	.hero .label, .hero .caption { color: var(--on-cone-muted); }
	.hero .time { margin: 2px 0; font-size: 38px; line-height: 44px; }
	.clock { text-align: center; padding: var(--space-3) 0; overflow: hidden; }
	.clock .time { font-size: 52px; line-height: 60px; white-space: nowrap; }
	.clock.over .time { color: var(--leaf); }
	.gap { margin-top: var(--space-3); }
	.gap-s { margin-top: var(--space-2); }
	.chips-title { margin-bottom: 6px; }
	.exits { display: flex; flex-wrap: wrap; align-content: flex-start; gap: 6px; overflow: hidden; }
	.chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px; border-radius: var(--radius-pill); background: var(--surface); border: 2px solid transparent; font-size: 14px; line-height: 20px; font-variant-numeric: tabular-nums; }
	.chip.t { border-color: var(--control-border); }
	.chip.f { border-color: var(--late); color: var(--late); }
	.rate { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); }
	.rate .btn { padding: 0 var(--space-3); }
	.rate .bad { border-color: var(--late); color: var(--late); }
	.stats { flex: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-2); }
	.stats > div { background: var(--surface); border-radius: var(--radius-md); padding: var(--space-2) var(--space-3); }
	.stats .action { white-space: nowrap; }
	.toast { flex: none; background: var(--surface); border-radius: var(--radius-md); padding: var(--space-2) var(--space-3); }
	.state { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-weight: 600; font-size: 14px; border: 2px solid var(--control-border); }
	.state.sС { background: var(--leaf); border-color: var(--leaf); color: var(--surface); }
	.state.sЗ { border-color: var(--late); color: var(--late); }
	.quip { font-style: italic; }
	.foot { flex: none; margin-top: auto; display: flex; flex-direction: column; gap: 6px; }
	.foot .btn-primary { text-decoration: none; }
	.centered { text-align: center; align-self: center; }
	.plain { list-style: none; margin: 0; padding: 0; }
	.plain li { padding: 2px 0; }
	.tag { font-size: 11px; line-height: 16px; padding: 0 6px; border-radius: var(--radius-pill); background: var(--line); color: var(--ink-muted); white-space: nowrap; }
	.late { color: var(--late); }
</style>
