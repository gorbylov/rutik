<script lang="ts">
	// Подія: що це, стан і дії, які для цього стану мають сенс.
	import { enhance, type SubmitFunction } from '$app/forms';
	import { daysBetween, fmtDate, nDays, relDay } from '#lib/health/dates.ts';
	import { GIVEN_LABEL, notifyText } from '#lib/health/form.ts';
	import { KIND_EMOJI } from '#lib/health/status.ts';
	import type { EventView } from '#lib/server/health/actions.ts';
	import { DAY_SHORT, weekdayOf } from '#lib/walks/schedule.ts';
	import HealthKey from './HealthKey.svelte';
	import StepTitle from './StepTitle.svelte';

	type Next = 'give' | 'book' | 'form' | 'delete';
	let { event, today, busy, error, give, ungive, go, onclose }: {
		event: EventView; today: string; busy: boolean; error: string;
		give: SubmitFunction; ungive: SubmitFunction; go: (step: Next) => void; onclose: () => void;
	} = $props();

	const o = $derived(event.occurrence);
	const vaccine = $derived(o.kind === 'vaccine');
	const waiting = $derived(event.status === 'due' || event.status === 'late');
	const notices = $derived(event.form.notify.map((n) => notifyText(n, o.time !== null)).join(', ') || 'ні');

	const fact = $derived.by(() => {
		if (o.dose) return `Дано ${fmtDate(o.dose.givenDate, today)}, ${o.dose.userName}`;
		if (event.status === 'late') return `Прострочено ${nDays(daysBetween(o.date, today))}`;
		if (event.status === 'due') return 'Час дати';
		if (event.status === 'missed') return 'Не дано';
		const when = relDay(o.date, today);
		return o.booked ? `Записані до лікаря, ${when}` : when[0].toUpperCase() + when.slice(1);
	});
</script>

<div class="head">
	<StepTitle>{KIND_EMOJI[o.kind]} {o.title}</StepTitle>
	<div>{DAY_SHORT[weekdayOf(o.date)]}, {fmtDate(o.date, today)}{o.time ? `, ${o.time}` : ''}</div>
	<div class="caption muted">{o.orphan ? 'за попереднім графіком' : event.rule}</div>
</div>

<div class="fact">
	<div class="body-strong" class:late={event.status === 'late'}>{fact}</div>
	{#if o.dose?.note}<div class="caption">{o.dose.note}</div>{/if}
	<div class="caption muted">Нагадати: {notices}</div>
	{#if event.form.note}<div class="caption">{event.form.note}</div>{/if}
</div>

{#if error}<p class="body danger" role="alert">{error}</p>{/if}

<div class="stack">
	{#if o.dose}
		<form method="POST" action="?/healthUngive" use:enhance={ungive}>
			<HealthKey of={event.occurrence} />
			<button class="btn btn-block" disabled={busy}>Зняти позначку</button>
		</form>
	{:else if waiting && vaccine}
		<button type="button" class="btn btn-primary action" disabled={busy} onclick={() => go('give')}>{GIVEN_LABEL.vaccine}</button>
	{:else if waiting}
		<form method="POST" action="?/healthGive" use:enhance={give}>
			<HealthKey of={event.occurrence} />
			<input type="hidden" name="givenDate" value={today} />
			<button class="btn btn-primary action" disabled={busy}>{GIVEN_LABEL.pill}</button>
		</form>
		{#if o.time === null}
			<button type="button" class="btn btn-block" disabled={busy} onclick={() => go('give')}>Дали іншого дня</button>
		{/if}
	{:else}
		{#if vaccine && !o.booked}
			<button type="button" class="btn btn-primary action" disabled={busy} onclick={() => go('book')}>Записалися до лікаря</button>
		{/if}
		<button type="button" class="btn btn-block" disabled={busy} onclick={() => go('give')}>{GIVEN_LABEL[o.kind]}{event.status === 'plan' ? ' раніше' : ''}</button>
	{/if}
</div>

{#if !o.orphan}
	<div class="two">
		<button type="button" class="btn" disabled={busy} onclick={() => go('form')}>Змінити</button>
		<button type="button" class="btn btn-danger" disabled={busy} onclick={() => go('delete')}>Видалити</button>
	</div>
{/if}
<button type="button" class="link" onclick={onclose}>Закрити</button>

<style>
	.head, .fact { overflow-wrap: anywhere; }
	.fact { background: var(--ground); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); }
	.two { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); }
	.two .btn { padding: 0 var(--space-3); }
</style>
