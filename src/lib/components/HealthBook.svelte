<script lang="ts">
	// Візит до лікаря: переносить лише одну подію на день і час візиту.
	import { enhance, type SubmitFunction } from '$app/forms';
	import type { EventView } from '#lib/server/health/actions.ts';
	import HealthKey from './HealthKey.svelte';

	let { event, today, busy, error, submit, oncancel }: {
		event: EventView; today: string; busy: boolean; error: string; submit: SubmitFunction; oncancel: () => void;
	} = $props();

	const planned = $derived(event.occurrence.date);
</script>

<div class="title">Записалися до лікаря</div>
<p class="muted">Перенесе лише цю подію. Наступні лишаться за графіком.</p>
<form method="POST" action="?/healthBook" use:enhance={submit}>
	<HealthKey of={event.key} />
	<div class="two">
		<label class="field"><span class="label">День</span><input type="date" name="date" min={today} max="2100-12-31" value={planned > today ? planned : today} required /></label>
		<label class="field"><span class="label">Час</span><input type="time" name="time" value="10:00" /></label>
	</div>
	{#if error}<p class="body danger" role="alert">{error}</p>{/if}
	<button class="btn btn-primary action" disabled={busy}>Зберегти</button>
</form>
<button type="button" class="link" onclick={oncancel}>Скасувати</button>

<style>
	form { display: flex; flex-direction: column; gap: var(--space-4); }
	.two { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); }
	.field { min-width: 0; }
	.field input { width: 100%; min-width: 0; }
</style>
