<script lang="ts">
	// Шторка «Змінити»: час, лічильники, видалення з підтвердженням. Працює на обох сторінках через ?/edit і ?/delete.
	import { enhance } from '$app/forms';
	import type { WalkView } from '#lib/server/walks/view.ts';
	import Sheet from './Sheet.svelte';
	import Stepper from './Stepper.svelte';

	let { walk = $bindable(null), maxLocalInput }: { walk?: WalkView | null; maxLocalInput: string } = $props();

	let open = $state(false);
	let pee = $state(0);
	let poo = $state(0);
	let confirming = $state(false);
	let error = $state('');
	let busy = $state(false);

	// Нова прогулянка для редагування: відкрити шторку з її значеннями.
	$effect(() => {
		if (walk) {
			pee = walk.peeCount;
			poo = walk.pooCount;
			confirming = false;
			error = '';
			open = true;
		}
	});
	// Шторку закрили (кнопкою, Escape чи натиском на тло): забути прогулянку.
	$effect(() => {
		if (!open) walk = null;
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
				if (result.data?.message === 'Цієї прогулянки вже немає.') await update({ reset: false });
			} else {
				error = 'Не вдалося зберегти. Перевірте з\'єднання і натисніть ще раз.';
			}
		};
	};
</script>

<Sheet bind:open label="Зміна прогулянки">
	{#if walk}
		{#if confirming}
			<div class="action">Видалити прогулянку о {walk.time}?</div>
			<p class="body muted">Запис зникне з історії. Повідомлення в Slack про це не буде.</p>
			{#if error}<p class="body danger" role="alert">{error}</p>{/if}
			<form method="POST" action="?/delete" use:enhance={submit} class="stack">
				<input type="hidden" name="id" value={walk.id} />
				<button class="btn btn-block btn-danger action" disabled={busy}>Видалити прогулянку</button>
				<button type="button" class="btn btn-block action" onclick={() => (confirming = false)}>Залишити</button>
			</form>
		{:else}
			<div class="action">Прогулянка, {walk.userName}</div>
			<form method="POST" action="?/edit" use:enhance={submit} class="stack">
				<input type="hidden" name="id" value={walk.id} />
				<label class="field">
					<span class="label muted">Коли гуляли</span>
					<input type="datetime-local" name="walkedAt" value={walk.localInput} max={maxLocalInput} required />
				</label>
				<div class="steppers">
					<Stepper name="pee" emoji="💦" label="пісь" bind:value={pee} />
					<Stepper name="poo" emoji="💩" label="как" bind:value={poo} />
				</div>
				{#if error}<p class="body danger" role="alert">{error}</p>{/if}
				<button class="btn btn-primary action" disabled={busy}>Зберегти зміни</button>
			</form>
			<button type="button" class="btn btn-block btn-danger action" onclick={() => { confirming = true; error = ''; }}>Видалити прогулянку</button>
			<button type="button" class="link body" onclick={() => (open = false)}>Скасувати</button>
		{/if}
	{/if}
</Sheet>
