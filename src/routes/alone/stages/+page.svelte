<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { goto } from '$app/navigation';
	import { fmtDuration } from '#lib/training/format.ts';
	import { STAGES, rangeOf } from '#lib/training/stages.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let status = $state('');
	const HOURS = [1, 2, 3, 4, 5, 6, 7, 8];

	const FAILED = 'Не вдалося зберегти. Спробуйте ще раз.';
	// Збій дії показує її повідомлення; успішна зміна етапу веде на головну розділу.
	const submit: SubmitFunction = ({ action }) => {
		status = '';
		const toStage = action.search === '?/stage';
		return async ({ result, update }) => {
			if (result.type === 'failure') status = (result.data as { message?: string } | undefined)?.message ?? FAILED;
			else if (result.type === 'error') status = FAILED;
			if (result.type === 'success' && toStage) await goto('/alone');
			else await update({ reset: false });
		};
	};
	const onGoal = (e: Event) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit();
</script>

<svelte:head>
	<title>Етапи · Рутік</title>
</svelte:head>

<div class="topbar">
	<a class="link label" href="/alone">← Назад</a>
	<h1 class="action">Етапи</h1>
</div>
<p class="caption muted">Етап можна змінити вручну в будь-який бік: розгорніть потрібний і натисніть кнопку. Сесії при цьому нікуди не зникають.</p>

{#each STAGES as x (x.n)}
	<details class="card" open={x.n === data.stage}>
		<summary class="row"><span class="body-strong">{x.n} · {x.name}</span><span class="tag">{x.n < data.stage ? 'пройдено' : x.n === data.stage ? 'зараз' : x.span}</span></summary>
		<p class="body">{x.goal}</p>
		<ul class="caption muted">
			{#each x.todo as t}<li>• {t}</li>{/each}
		</ul>
		{#if x.n === 6}
			<form method="POST" action="?/goal" use:enhance={submit} class="goal">
				<label class="label" for="goal-hours">Ваша звична тривалість відходу</label>
				<select id="goal-hours" name="hours" value={String(Math.min(8, Math.max(1, Math.round(data.goalSec / 3600))))} onchange={onGoal}>
					{#each HOURS as h}<option value={String(h)}>{h} год</option>{/each}
				</select>
			</form>
			<p class="caption muted">Діапазон: {rangeOf(6, data.goalSec)} · ціль {fmtDuration(data.goalSec)}</p>
		{/if}
		{#if x.n === data.stage}
			{#if data.checks.length}
				<div class="label muted">Умови переходу на етап {x.n + 1}</div>
				{#each data.checks as c}
					{#if c.auto}
						<div class="check auto" class:on={c.on}>
							<span class="box" aria-hidden="true">{c.on ? '✓' : ''}</span>
							<span class="body">{c.text} <span class="tag">рахується само</span></span>
						</div>
					{:else}
						<form method="POST" action="?/check" use:enhance={submit}>
							<input type="hidden" name="item" value={c.item} />
							<input type="hidden" name="on" value={c.on ? '0' : '1'} />
							<button class="check" class:on={c.on} aria-pressed={c.on}>
								<span class="box" aria-hidden="true">{c.on ? '✓' : ''}</span>
								<span class="body">{c.text}</span>
							</button>
						</form>
					{/if}
				{/each}
			{/if}
			{#if data.canAdvance && data.stage < 7}
				<form method="POST" action="?/stage" use:enhance={submit}>
					<input type="hidden" name="stage" value={x.n + 1} />
					<button class="btn btn-block action">Перейти на етап {x.n + 1}</button>
				</form>
			{/if}
		{:else}
			<form method="POST" action="?/stage" use:enhance={submit}>
				<input type="hidden" name="stage" value={x.n} />
				<button class="btn btn-block label">{x.n < data.stage ? 'Повернутися на етап' : 'Перейти на етап'} {x.n}</button>
			</form>
		{/if}
	</details>
{/each}
<p class="label danger" role="status">{status}</p>

<style>
	h1 { margin: 0; }
	.card { background: var(--surface); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); }
	.card > :not(summary) { margin-top: var(--space-2); }
	.row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); cursor: pointer; }
	ul { list-style: none; margin: 0; padding: 0; }
	.tag { font-size: 11px; line-height: 16px; padding: 0 6px; border-radius: var(--radius-pill); background: var(--line); color: var(--ink-muted); white-space: nowrap; }
	.check { display: flex; gap: var(--space-3); align-items: flex-start; background: none; border: 0; padding: 6px 0; text-align: left; cursor: pointer; width: 100%; min-height: 36px; color: inherit; font: inherit; }
	.check .box { width: 24px; height: 24px; flex: none; border-radius: 6px; border: 2px solid var(--control-border); display: grid; place-items: center; font-size: 15px; line-height: 1; }
	.check.on .box { background: var(--leaf); border-color: var(--leaf); color: var(--surface); }
	.check.auto { cursor: default; }
	.goal { display: flex; flex-direction: column; gap: 6px; }
	select { min-height: var(--tap-min); border-radius: var(--radius-sm); border: 2px solid var(--control-border); background: var(--ground); padding: 0 var(--space-3); font: inherit; color: inherit; }
	.danger { color: var(--danger); min-height: 20px; }
</style>
