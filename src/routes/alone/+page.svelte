<script lang="ts">
	import { enhance } from '$app/forms';
	import AloneLinks from '#lib/components/AloneLinks.svelte';
	import SessionBars from '#lib/components/SessionBars.svelte';
	import StageSteps from '#lib/components/StageSteps.svelte';
	import { fmtDuration } from '#lib/training/format.ts';
	import { STAGES } from '#lib/training/stages.ts';
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const kind = $derived(STAGES[data.stage].kind);
	const today = $derived(data.cues.at(-1) ?? { ok: 0, total: 0 });

	// Перше відкриття розділу гасить позначку «нове» в меню.
	onMount(() => {
		try {
			localStorage.setItem('rutik:alone-seen', '1');
		} catch {
			// localStorage недоступний: позначки просто не буде.
		}
	});
</script>

<svelte:head>
	<title>Сам удома · Рутік</title>
</svelte:head>

<div class="alone">
	<div class="topbar">
		<a class="link label" href="/">← Головна</a>
		<h1 class="action">Сам удома</h1>
	</div>
	<StageSteps stage={data.stage} />

	{#if kind === 'exits'}
		{@const last = data.last}
		{@const target = data.target ?? 0}
		<div class="hero">
			<div class="row">
				<span class="label">{last ? `Остання сесія · ${last.day}` : `Етап ${data.stage}: ще без сесій`}</span>
				<span class="streak" role="img" aria-label="Спокійних сесій на цілі поспіль: {Math.min(data.streak, 3)} з 3">
					{#each [0, 1, 2] as i}
						<i class:on={i < data.streak}>{i < data.streak ? '✓' : ''}</i>
					{/each}
				</span>
			</div>
			<div class="time">{last ? fmtDuration(last.longest) : '—'}</div>
			<div class="caption">{last ? `${last.by} · виходів ${last.exits.length} · ${last.fails ? `зривів ${last.fails}` : 'без зривів'} · ` : ''}ціль {fmtDuration(target)}</div>
		</div>

		{#if data.hint.kind === 'rollback'}
			<div class="note is-late">
				<div class="label late">Два зриви поспіль. Рутік натякає: поспішили.</div>
				<div class="row">
					<form method="POST" action="?/cut" use:enhance><button class="btn label">Мінус 40% часу</button></form>
					<form method="POST" action="?/stage" use:enhance>
						<input type="hidden" name="stage" value={data.stage - 1} />
						<button class="btn label">Етап назад</button>
					</form>
				</div>
			</div>
		{:else if data.hint.kind === 'advance'}
			<div class="note is-good">
				<div class="label good">Три з трьох, усі умови виконано. Хтось заслужив конг.</div>
				<form method="POST" action="?/stage" use:enhance>
					<input type="hidden" name="stage" value={data.stage + 1} />
					<button class="btn btn-block action">Перейти на етап {data.stage + 1}</button>
				</form>
			</div>
		{:else if data.hint.kind === 'checks'}
			<p class="body quip">Три з трьох! Лишилося відмітити умови в <a class="link" href="/alone/stages">«Етапах»</a>.</p>
		{:else if data.hint.kind === 'plateau'}
			<p class="body quip">Три тижні без прогресу. За планом це привід піти до поведінківця або ветеринара.</p>
		{:else if data.hint.kind === 'cut'}
			<p class="body quip">Робочий час зменшено на 40%. Крок назад, щоб потім два вперед.</p>
		{:else}
			<p class="body quip">{data.hint.text}</p>
		{/if}

		{#if data.stageSessions.length}
			<SessionBars sessions={data.stageSessions} {target} />
		{:else}
			<div class="card grow">
				<div class="label muted">Динаміка</div>
				<p class="body muted">Тут з'являться стовпчики після першої сесії. Поки що графік такий самий порожній, як квартира, коли ви за дверима.</p>
			</div>
		{/if}

		<div class="foot">
			<a class="btn btn-primary action" href="/alone/session">Почати сесію</a>
			<AloneLinks />
		</div>
	{:else if kind === 'probe'}
		<div class="hero">
			<div class="label">Етап 0 · діагностика · поріг</div>
			<div class="time">{data.threshold !== null ? fmtDuration(data.threshold) : '—'}</div>
			<div class="caption">{data.probes.length ? `виміри: ${data.probes.map(fmtDuration).join(', ')}` : 'ще не виміряно'} · треба 2 близькі</div>
		</div>
		<p class="body quip">{data.hint.kind === 'quip' ? data.hint.text : ''}</p>
		<div class="card grow">
			<div class="label muted">Як міряти поріг</div>
			<ul class="body plain">
				<li>• Вийдіть як завжди й дивіться камеру.</li>
				<li>• Щойно гавкіт чи скавчання, повертайтеся.</li>
				<li>• Не тримайте Рутіка в паніці заради тесту.</li>
			</ul>
		</div>
		<div class="foot">
			<a class="btn btn-primary action" href="/alone/session">Пробний вихід</a>
			<AloneLinks />
		</div>
	{:else}
		<div class="hero">
			<div class="row spread"><span class="label">Етап 1 · сигнали без виходу</span><span class="label">сьогодні</span></div>
			<div class="time">{today.ok} з {today.total}</div>
			<div class="caption">потрібно 9 з 10 три дні поспіль, 5–10 на день</div>
		</div>
		<p class="body quip">{data.hint.kind === 'quip' ? data.hint.text : ''}</p>
		<div class="card grow tight">
			<div class="label muted">Останні три дні</div>
			<div class="days3">
				{#each data.cues.slice(-3) as d (d.date)}
					<div><div class="caption muted">{d.day}</div><div class="body-strong" class:good={d.good}>{d.ok} з {d.total}</div></div>
				{/each}
			</div>
			<div class="label muted">Щодня</div>
			<ul class="body plain">
				<li>• Прогулянка з нюханням <span class="tag">{data.lastWalkToday ? `сьогодні о ${data.lastWalkToday}` : 'сьогодні ще не було'}</span></li>
				<li>• 10–15 хв роботи для носа</li>
				<li>• Приходи й відходи без драми</li>
			</ul>
		</div>
		<div class="foot">
			<div class="counter">
				<form method="POST" action="?/cue" use:enhance><input type="hidden" name="calm" value="1" /><button class="btn btn-block label">Лежить спокійно</button></form>
				<form method="POST" action="?/cue" use:enhance><input type="hidden" name="calm" value="0" /><button class="btn btn-block label">Встала за мною</button></form>
			</div>
			<AloneLinks />
		</div>
	{/if}
</div>

<style>
	/* Висота колонки задана в app.css (.column:has(> .alone)), тож .grow справді стискається. */
	.alone { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: var(--space-3); }
	.topbar { min-height: var(--tap-min); flex: none; }
	.hero { flex: none; background: var(--cone); color: var(--on-cone); border-radius: var(--radius-lg); padding: var(--space-3) var(--space-4); }
	.hero .label, .hero .caption { color: var(--on-cone-muted); }
	.hero .time { margin: 2px 0; font-size: 38px; line-height: 44px; }
	.row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); }
	.note .row { justify-content: flex-start; }
	.card { background: var(--surface); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); }
	.grow { flex: 1; min-height: 0; overflow: hidden; }
	.note { flex: none; border: 2px solid var(--control-border); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); }
	.note.is-late { border-color: var(--late); }
	.note.is-good { border-color: var(--leaf); }
	.note .btn { min-height: 40px; padding: 0 var(--space-4); white-space: nowrap; }
	.good { color: var(--leaf); }
	.quip { font-style: italic; flex: none; }
	.foot { flex: none; margin-top: auto; display: flex; flex-direction: column; gap: 6px; }
	.foot .btn-primary { text-decoration: none; }
	.plain { list-style: none; margin: 0; padding: 0; }
	.plain li { padding: 2px 0; }
	/* Етап 1: картка найвища з усіх, на 360×660 без цих відступів останній рядок підрізався. */
	.tight { gap: 6px; }
	.tight .plain li { padding: 0; }
	.tight .days3 > div { padding: 4px 8px; }
	.tag { font-size: 11px; line-height: 16px; padding: 0 6px; border-radius: var(--radius-pill); background: var(--line); color: var(--ink-muted); white-space: nowrap; }
	.streak { display: flex; gap: 6px; }
	.streak i { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--control-border); display: grid; place-items: center; font-style: normal; font-size: 12px; line-height: 1; color: var(--on-cone); }
	.streak i.on { background: var(--leaf); border-color: var(--leaf); color: var(--surface); }
	.days3 { display: flex; gap: var(--space-2); }
	.days3 > div { flex: 1; background: var(--ground); border-radius: var(--radius-sm); padding: 6px 8px; text-align: center; }
	.counter { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); }
	.counter .btn { padding: 0 var(--space-3); }
	h1 { margin: 0; }
</style>
