<script lang="ts">
	// Шторка зміни домашнього запису: час, місце, лічильники, видалення з підтвердженням. Дії ?/editAccident і ?/deleteAccident.
	import { enhance } from '$app/forms';
	import type { AccidentView } from '#lib/server/walks/view.ts';
	import type { Place } from '#lib/walks/accidents.ts';
	import PlacePicker from './PlacePicker.svelte';
	import Sheet from './Sheet.svelte';
	import Stepper from './Stepper.svelte';

	let { accident = $bindable(null), maxLocalInput }: { accident?: AccidentView | null; maxLocalInput: string } = $props();

	let open = $state(false);
	let pee = $state(0);
	let poo = $state(0);
	let place: Place = $state('floor');
	let confirming = $state(false);
	let error = $state('');
	let busy = $state(false);

	// Новий запис для зміни: відкрити шторку з його значеннями.
	$effect(() => {
		if (accident) {
			pee = accident.peeCount;
			poo = accident.pooCount;
			place = accident.place;
			confirming = false;
			error = '';
			open = true;
		}
	});
	// Шторку закрили (кнопкою, Escape чи натиском на тло): забути запис.
	$effect(() => {
		if (!open) accident = null;
	});

	const submit = () => {
		busy = true;
		error = '';
		return async ({ result, update }: { result: { type: string; data?: Record<string, unknown> }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
			busy = false;
			if (result.type === 'success') {
				open = false;
				await update({ reset: false });
			} else if (result.type === 'failure') {
				error = String(result.data?.message ?? 'Не вдалося зберегти. Спробуйте ще раз.');
				if (result.data?.message === 'Цього запису вже немає.') await update({ reset: false });
			} else {
				error = 'Не вдалося зберегти. Перевірте з\'єднання і натисніть ще раз.';
			}
		};
	};
</script>

<Sheet bind:open label="Зміна запису «вдома»">
	{#if accident}
		{#if confirming}
			<div class="action">Видалити запис «вдома» о {accident.time}?</div>
			<p class="body muted">Запис зникне з історії. Повідомлення в Slack про це не буде.</p>
			{#if error}<p class="body danger" role="alert">{error}</p>{/if}
			<form method="POST" action="?/deleteAccident" use:enhance={submit} class="stack">
				<input type="hidden" name="id" value={accident.id} />
				<button class="btn btn-block btn-danger action" disabled={busy}>Видалити запис</button>
				<button type="button" class="btn btn-block action" onclick={() => (confirming = false)}>Залишити</button>
			</form>
		{:else}
			<div class="action">Вдома, {accident.userName}</div>
			<form method="POST" action="?/editAccident" use:enhance={submit} class="stack">
				<input type="hidden" name="id" value={accident.id} />
				<label class="field">
					<span class="label muted">Коли сталося</span>
					<input type="datetime-local" name="happenedAt" value={accident.localInput} max={maxLocalInput} required />
				</label>
				<PlacePicker bind:value={place} />
				<div class="steppers">
					<Stepper name="pee" emoji="💦" label="пісь" bind:value={pee} />
					<Stepper name="poo" emoji="💩" label="как" bind:value={poo} />
				</div>
				{#if pee + poo === 0}<p class="caption muted">Позначте, що саме сталося.</p>{/if}
				{#if error}<p class="body danger" role="alert">{error}</p>{/if}
				<button class="btn btn-primary action" disabled={busy || pee + poo === 0}>Зберегти зміни</button>
			</form>
			<button type="button" class="btn btn-block btn-danger action" onclick={() => { confirming = true; error = ''; }}>Видалити запис</button>
			<button type="button" class="link body" onclick={() => (open = false)}>Скасувати</button>
		{/if}
	{/if}
</Sheet>
