<script module lang="ts">
	import type { ShiftOffer } from '#lib/client/healthReply.ts';
	import type { EventView } from '#lib/server/health/actions.ts';

	/** Щойно записане «дано», після якого сервер питає про наступну дату. */
	type Given = { offer: ShiftOffer; givenDate: string; undoId: string | null };
	export type HealthTarget =
		| { mode: 'event' | 'give'; event: EventView }
		| ({ mode: 'shift'; event: EventView } & Given)
		| { mode: 'new' }
		| null;
</script>

<script lang="ts">
	// Усі шторки «Здоров'я». Працюють на кожній сторінці, що має healthActions.
	import { enhance, type SubmitFunction } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { healthReply, type HealthDone, type Send } from '#lib/client/healthReply.ts';
	import { daysBetween, fmtDate, nDays } from '#lib/health/dates.ts';
	import { GIVEN_LABEL } from '#lib/health/form.ts';
	import { untrack } from 'svelte';
	import HealthBook from './HealthBook.svelte';
	import HealthEvent from './HealthEvent.svelte';
	import HealthForm from './HealthForm.svelte';
	import HealthGive from './HealthGive.svelte';
	import HealthKey from './HealthKey.svelte';
	import HealthScope from './HealthScope.svelte';
	import Sheet from './Sheet.svelte';
	import StepTitle from './StepTitle.svelte';

	let { target = $bindable(null), today, ondone }: {
		target?: HealthTarget;
		today: string;
		/** error — відмова, про яку скаже сторінка: графік змінився або шторку закрили, поки йшов запит. */
		ondone: (text: string, undoId: string | null, error?: boolean) => void;
	} = $props();

	type Step = 'event' | 'give' | 'book' | 'form' | 'delete' | 'shift';
	let open = $state(false);
	let step = $state<Step>('event');
	let given: Given | null = $state.raw(null);
	let busy = $state(false);
	let error = $state('');

	const event = $derived(target && target.mode !== 'new' ? target.event : null);
	const label = $derived(
		step === 'form' ? (event ? 'Змінити подію' : 'Нова подія')
		: step === 'give' && event ? GIVEN_LABEL[event.occurrence.kind]
		: { event: 'Подія', give: 'Подія', book: 'Записалися до лікаря', delete: 'Видалити подію', shift: 'Наступна дата' }[step]
	);

	$effect(() => {
		if (!target) return;
		step = target.mode === 'new' ? 'form' : target.mode;
		given = target.mode === 'shift' ? { offer: target.offer, givenDate: target.givenDate, undoId: target.undoId } : null;
		error = '';
		open = true;
	});
	// Шторку закрили (кнопкою, Escape чи натиском на тло).
	$effect(() => {
		if (!open) untrack(leave);
	});

	function leave() {
		// Без відповіді про наступну дату графік лишається, а сам запис уже зроблено.
		if (given) ondone('Записано.', given.undoId);
		given = null;
		target = null;
	}

	const close = () => (open = false);

	function go(next: Step) {
		error = '';
		step = next;
	}

	const send: Send = (done, failed) => ({ cancel }) => {
		if (busy) return cancel();
		busy = true;
		error = '';
		const sent = target;
		return async ({ result, update }) => {
			try {
				// Сесія скінчилась: SvelteKit веде на вхід.
				if (result.type === 'redirect') return await update();
				const reply = healthReply(result);
				const here = open && target === sent;
				if (reply.ok) done(reply, here);
				else if (here && !reply.stale) {
					error = reply.message;
					failed?.();
				} else {
					// Відкрита подія застаріла, повторити з нею вже нічого не можна.
					if (here) {
						given = null;
						close();
					}
					ondone(reply.message, null, true);
				}
				if (reply.ok || reply.stale) await invalidateAll();
			} finally {
				busy = false;
			}
		};
	};

	const saved = (text: string) => (reply: HealthDone, here: boolean) => {
		if (here) close();
		ondone(text, reply.undoId);
	};

	const give: SubmitFunction = (input) =>
		send((reply, here) => {
			if (!here || !reply.shift) return saved('Записано.')(reply, here);
			given = { offer: reply.shift, givenDate: String(input.formData.get('givenDate')), undoId: reply.undoId };
			step = 'shift';
		})(input);

	const book: SubmitFunction = (input) => {
		const time = input.formData.get('time');
		return send(saved(`Візит ${fmtDate(String(input.formData.get('date')), today)}${time ? ` о ${time}` : ''}.`))(input);
	};

	const shift: SubmitFunction = (input) => {
		if (!given) return input.cancel();
		const text = `Наступна ${fmtDate(given.offer.shifted, today)}, далі від неї.`;
		return send((reply, here) => {
			// Скасовувати далі можна саме зсув; про запис окремо не повідомляємо.
			if (here) given = null;
			saved(text)(reply, here);
		})(input);
	};
</script>

<Sheet bind:open {label}>
	{#if step === 'form'}
		<HealthForm {event} {today} {busy} {error} {send} {saved} oncancel={close} />
	{:else if event}
		{#if step === 'event'}
			<HealthEvent {event} {today} {busy} {error} {give} ungive={send(saved('Позначку знято.'))} {go} onclose={close} />
		{:else if step === 'give'}
			<HealthGive {event} {today} {busy} {error} submit={give} oncancel={close} />
		{:else if step === 'book'}
			<HealthBook {event} {today} {busy} {error} submit={book} oncancel={close} />
		{:else if step === 'delete'}
			<!-- Запис «дано» переживає видалення однієї події, тож для даної такий вибір нічого б не змінив. -->
			<HealthScope {event} onlyThis={!event.occurrence.dose} {busy} {error} submit={send(saved('Видалено.'))} oncancel={close} />
		{:else if step === 'shift' && given}
			{@const late = daysBetween(event.occurrence.date, given.givenDate)}
			<StepTitle>Наступна дата</StepTitle>
			<p>Дали на {nDays(Math.abs(late))} {late > 0 ? 'пізніше' : 'раніше'}, ніж за графіком. Коли давати наступну?</p>
			{#if error}<p class="body danger" role="alert">{error}</p>{/if}
			<button type="button" class="btn btn-block" disabled={busy} onclick={close}>За графіком: {fmtDate(given.offer.planned, today)}</button>
			<form method="POST" action="?/healthShift" use:enhance={shift}>
				<HealthKey of={event.occurrence} />
				<button class="btn btn-block" disabled={busy}>Відлічити від {fmtDate(given.givenDate, today)}: {fmtDate(given.offer.shifted, today)}</button>
			</form>
		{/if}
	{/if}
</Sheet>
