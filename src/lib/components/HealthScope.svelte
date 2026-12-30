<script lang="ts">
	// Що змінити чи видалити: одну подію, цю й наступні чи всі. Для неповторюваної події — лише підтвердження видалення.
	import { enhance, type SubmitFunction } from '$app/forms';
	import type { EventView } from '#lib/server/health/actions.ts';
	import HealthKey from './HealthKey.svelte';
	import StepTitle from './StepTitle.svelte';

	let { event, edit = null, onlyThis, busy, error = '', submit, oncancel }: {
		event: EventView;
		/** JSON зміненої форми й тієї, з якою подію відкрили; null — видалення. */
		edit?: { series: string; opened: string } | null;
		onlyThis: boolean; busy: boolean; error?: string; submit: SubmitFunction; oncancel: () => void;
	} = $props();

	const removing = $derived(!edit);
</script>

<StepTitle>
	{#if !event.repeats}Видалити подію?{:else if removing}Видалити повторювану подію{:else}Змінити повторювану подію{/if}
</StepTitle>
{#if !event.repeats}<p class="muted">Запис про вже дане теж буде видалено.</p>{/if}
{#if error}<p class="body danger" role="alert">{error}</p>{/if}
<form method="POST" action={removing ? '?/healthDelete' : '?/healthEdit'} class="stack" use:enhance={submit}>
	<HealthKey of={event.occurrence} />
	{#if edit}
		<input type="hidden" name="series" value={edit.series} />
		<input type="hidden" name="opened" value={edit.opened} />
	{/if}
	{#if event.repeats}
		{#if onlyThis}<button class="btn btn-block" name="scope" value="this" disabled={busy}>Лише ця подія</button>{/if}
		<button class="btn btn-block" name="scope" value="next" disabled={busy}>Ця й усі наступні</button>
		<button class="btn btn-block" name="scope" value="all" disabled={busy}>Усі події</button>
	{:else}
		<button class="btn btn-block btn-danger action" name="scope" value="all" disabled={busy}>Видалити подію</button>
	{/if}
</form>
{#if event.repeats}
	<p class="caption muted">{removing ? '«Усі події» видалить і записи про вже дане.' : 'Записи про вже дане не зміняться.'}</p>
{/if}
<button type="button" class="link" onclick={oncancel}>Скасувати</button>
