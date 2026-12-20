<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { fmtDuration } from '#lib/training/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let status = $state('');
	const CHIP = { calm: '', tense: 't', fail: 'f' } as const;
	const WORD = { С: 'спокій', Н: 'напруга', З: 'зрив' } as const;

	// Збій дії показує її повідомлення в рядку статусу.
	const submit: SubmitFunction = () => {
		status = '';
		return async ({ result, update }) => {
			if (result.type === 'failure') status = (result.data as { message?: string } | undefined)?.message ?? 'Не вдалося зберегти. Спробуйте ще раз.';
			else if (result.type === 'error') status = 'Не вдалося зберегти. Спробуйте ще раз.';
			await update();
		};
	};
</script>

<svelte:head>
	<title>Сесії · Рутік</title>
</svelte:head>

<div class="topbar">
	<a class="link label" href="/alone">← Назад</a>
	<h1 class="action">Сесії</h1>
</div>
<p class="caption muted">С: спокійна · Н: напружена, без гавкоту · З: зрив</p>

<div>
	{#each data.sessions as x (x.id)}
		<details class="item">
			<summary class="jrow">
				<div><div class="body-strong">{x.day}</div><div class="caption muted">етап {x.stage}</div></div>
				{#if x.probe}
					<div class="body-strong">пробний вихід · {fmtDuration(x.exits[0]?.s ?? 0)} до гавкоту</div>
				{:else}
					<div>
						<div class="body-strong">{fmtDuration(x.longest)}</div>
						<div class="caption muted">виходів {x.exits.length}, невдалих {x.fails} · {x.by}</div>
					</div>
					<span class="state s{x.state}" aria-label="Сесія: {WORD[x.state]}">{x.state}</span>
				{/if}
			</summary>
			<div class="detail">
				<div class="exits">
					{#each x.exits as e}
						<span class="chip {CHIP[e.r]}">{fmtDuration(e.s)}{e.r === 'fail' ? ' ✕' : e.r === 'tense' ? ' · напр.' : ''}</span>
					{/each}
				</div>
				<form method="POST" action="?/delete" use:enhance={submit}>
					<input type="hidden" name="id" value={x.id} />
					<button class="btn btn-block btn-danger label">Видалити сесію</button>
				</form>
			</div>
		</details>
	{:else}
		<p class="body muted">Ще немає сесій. Рутік не проти.</p>
	{/each}
</div>
<p class="label danger" role="status">{status}</p>

<style>
	h1 { margin: 0; }
	.jrow { display: grid; grid-template-columns: max-content 1fr auto; gap: var(--space-3); align-items: center; padding: var(--space-2) 0; cursor: pointer; list-style: none; }
	.jrow::-webkit-details-marker { display: none; }
	.item { border-bottom: 1px solid var(--line); }
	.detail { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-2) 0 var(--space-3); }
	.exits { display: flex; flex-wrap: wrap; gap: 6px; }
	.chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px; border-radius: var(--radius-pill); background: var(--surface); border: 2px solid transparent; font-size: 14px; line-height: 20px; font-variant-numeric: tabular-nums; }
	.chip.t { border-color: var(--control-border); }
	.chip.f { border-color: var(--late); color: var(--late); }
	.state { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-weight: 600; font-size: 14px; border: 2px solid var(--control-border); }
	.state.sС { background: var(--leaf); border-color: var(--leaf); color: var(--surface); }
	.state.sЗ { border-color: var(--late); color: var(--late); }
	.danger { color: var(--danger); min-height: 20px; }
</style>
