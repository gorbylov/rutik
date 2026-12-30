<script lang="ts">
	// Запис «дано» з вибором дня; для вакцини ще й клініка чи серія.
	import { enhance, type SubmitFunction } from '$app/forms';
	import { fmtDate } from '#lib/health/dates.ts';
	import { GIVEN_LABEL } from '#lib/health/form.ts';
	import type { EventView } from '#lib/server/health/actions.ts';
	import { addDays } from '#lib/walks/time.ts';
	import { untrack } from 'svelte';
	import HealthKey from './HealthKey.svelte';
	import Segments from './Segments.svelte';
	import StepTitle from './StepTitle.svelte';

	let { event, today, busy, error, submit, oncancel }: {
		event: EventView; today: string; busy: boolean; error: string; submit: SubmitFunction; oncancel: () => void;
	} = $props();

	type Day = 'today' | 'yesterday' | 'other';
	const DAYS = [['today', 'сьогодні'], ['yesterday', 'вчора'], ['other', 'інший день']] as const;
	let day: Day = $state('today');
	// today може змінитися, поки шторка відкрита: обраної людиною дати це не чіпає.
	const earlier = untrack(() => addDays(today, -2));

	const o = $derived(event.occurrence);
	// Час події ще не настав, а минулу вже записано: можливо, це повтор.
	const early = $derived(event.status === 'plan' ? event.last : null);
</script>

<StepTitle>{GIVEN_LABEL[o.kind]}: {o.title.toLowerCase()}</StepTitle>
<form method="POST" action="?/healthGive" use:enhance={submit}>
	<HealthKey of={event.occurrence} />
	<div class="field">
		<span class="label">Коли</span>
		<Segments label="Коли" options={DAYS} value={day} onchange={(d) => (day = d)} />
		{#if day === 'other'}
			<input type="date" name="givenDate" aria-label="Дата" min="2000-01-01" max={today} value={earlier} required />
		{:else}
			<input type="hidden" name="givenDate" value={day === 'today' ? today : addDays(today, -1)} />
		{/if}
	</div>
	{#if o.kind === 'vaccine'}
		<label class="field">
			<span class="label">Клініка, серія вакцини (необов’язково)</span>
			<input name="note" maxlength="300" autocomplete="off" />
		</label>
	{/if}
	{#if early}
		<p class="warn">Минулу записано {fmtDate(early.givenDate, today)}, {early.userName}. За графіком ця аж {fmtDate(o.date, today)}{o.time ? ` о ${o.time}` : ''}. Перевірте, чи це не повтор.</p>
	{/if}
	{#if error}<p class="body danger" role="alert">{error}</p>{/if}
	<button class="btn btn-primary action" disabled={busy}>Записати</button>
</form>
<button type="button" class="link" onclick={oncancel}>Скасувати</button>

<style>
	form { display: flex; flex-direction: column; gap: var(--space-4); }
	.field input { width: 100%; min-width: 0; }
	.warn { border: 2px solid var(--late); color: var(--late); border-radius: var(--radius-md); padding: var(--space-3); }
</style>
