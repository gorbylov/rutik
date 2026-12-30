<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { healthReply } from '#lib/client/healthReply.ts';
	import { refreshWhenReachable } from '#lib/client/refresh.ts';
	import HealthKey from '#lib/components/HealthKey.svelte';
	import HealthRow from '#lib/components/HealthRow.svelte';
	import HealthSheets, { type HealthTarget } from '#lib/components/HealthSheets.svelte';
	import type { Row } from '#lib/health/status.ts';
	import type { Occurrence } from '#lib/health/types.ts';
	import type { EventView } from '#lib/server/health/actions.ts';
	import { DAY_SHORT, weekdayOf } from '#lib/walks/schedule.ts';
	import { onMount, tick } from 'svelte';
	import type { PageProps } from './$types';

	const NOTICE_MS = 3500;
	const UNDO_MS = 7000;
	const SWIPE_PX = 60;

	let { data }: PageProps = $props();
	let target: HealthTarget = $state.raw(null);
	let busy = $state(false);
	let notice: { text: string; error: boolean; undoId: string | null } | null = $state.raw(null);
	let noticeTimer: ReturnType<typeof setTimeout> | undefined;
	/** Таблетка, кружечок якої натиснули. */
	let giving: EventView | null = $state.raw(null);
	let giveForm: HTMLFormElement | undefined = $state();

	const keyOf = (o: Occurrence) => `${o.seriesId}/${o.keyDate}/${o.keyIdx}`;
	const monthName = new Intl.DateTimeFormat('uk-UA', { month: 'long', timeZone: 'UTC' });
	function monthTitle(date: string): string {
		const name = monthName.format(new Date(`${date}T12:00:00Z`));
		return `${name[0].toUpperCase()}${name.slice(1)} ${date.slice(0, 4)}`;
	}
	// Перший місяць уже названо в навігації, далі назва стоїть там, де місяць змінюється.
	const days = $derived.by(() => {
		let shown = data.month ?? data.today.slice(0, 7);
		return data.agenda.days.map((day) => {
			const month = day.date.slice(0, 7);
			const heading = month === shown ? null : monthTitle(day.date);
			shown = month;
			return { ...day, heading };
		});
	});

	function show(text: string, undoId: string | null = null, error = false) {
		notice = { text, error, undoId };
		clearTimeout(noticeTimer);
		noticeTimer = setTimeout(() => (notice = null), undoId ? UNDO_MS : NOTICE_MS);
	}

	function openEvent(row: Row, mode: 'event' | 'give' = 'event') {
		target = { mode, event: data.events[keyOf(row.o)] };
	}

	async function giveNow(row: Row) {
		if (busy) return;
		if (row.o.kind === 'vaccine') return openEvent(row, 'give');
		giving = data.events[keyOf(row.o)];
		await tick();
		giveForm?.requestSubmit();
	}

	const give: SubmitFunction = ({ cancel }) => {
		if (busy || !giving) return cancel();
		busy = true;
		const event = giving;
		const givenDate = data.today;
		return async ({ result, update }) => {
			try {
				if (result.type === 'redirect') return await update();
				const reply = healthReply(result);
				if (!reply.ok) show(reply.message, null, true);
				else if (reply.shift && !target) target = { mode: 'shift', event, offer: reply.shift, givenDate, undoId: reply.undoId };
				else show('Записано.', reply.undoId);
				if (reply.ok || reply.stale) await invalidateAll();
			} finally {
				busy = false;
			}
		};
	};

	const undo: SubmitFunction = ({ cancel, formData }) => {
		if (busy) return cancel();
		busy = true;
		return async ({ result, update }) => {
			try {
				if (result.type === 'redirect') return await update();
				const reply = healthReply(result);
				if (reply.ok) notice = null;
				// Збій зв'язку: скасувати ще можна.
				else show(reply.message, reply.stale ? null : String(formData.get('undoId')), true);
				if (reply.ok || reply.stale) await invalidateAll();
			} finally {
				busy = false;
			}
		};
	};

	// Горизонтальний свайп гортає місяці.
	let touch: { x: number; y: number } | null = null;
	function ontouchstart(e: TouchEvent) {
		touch = !target && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
	}
	function ontouchend(e: TouchEvent) {
		if (!touch) return;
		const dx = e.changedTouches[0].clientX - touch.x;
		const dy = e.changedTouches[0].clientY - touch.y;
		touch = null;
		const month = dx < 0 ? data.next : data.prev;
		if (month && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > 2 * Math.abs(dy)) void goto(`/health?month=${month}`);
	}

	// Перше відкриття розділу гасить позначку «нове» в меню.
	onMount(() => {
		try {
			localStorage.setItem('rutik:health-seen', '1');
		} catch {
			// localStorage недоступний: позначки просто не буде.
		}
	});

	// Раз на 30 секунд і при поверненні на вкладку підтягуємо записи другої людини.
	$effect(() => {
		const refresh = () => {
			if (document.visibilityState !== 'visible' || target || busy) return;
			void refreshWhenReachable({ fetchFn: fetch, invalidate: invalidateAll, goToLogin: () => location.assign('/login') });
		};
		const timer = setInterval(refresh, 30_000);
		document.addEventListener('visibilitychange', refresh);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', refresh);
		};
	});
</script>

<svelte:head>
	<title>Здоров’я · Рутік</title>
</svelte:head>

<svelte:document {ontouchstart} {ontouchend} />

<div class="health">
	<div class="topbar">
		<h1 class="title">Здоров’я</h1>
		<a class="btn btn-small label" href="/">Назад</a>
	</div>
	<nav aria-label="Місяць">
		{#if data.prev}<a class="arrow" href="/health?month={data.prev}" aria-label="Попередній місяць">‹</a>{:else}<span></span>{/if}
		<span class="body-strong">{data.title}</span>
		{#if data.next}<a class="arrow" href="/health?month={data.next}" aria-label="Наступний місяць">›</a>{:else}<span></span>{/if}
	</nav>

	{#if data.agenda.pinned.length}
		<div class="list">
			{#each data.agenda.pinned as row (keyOf(row.o))}
				<HealthRow {row} {busy} onopen={() => openEvent(row)} ongive={() => giveNow(row)} />
			{/each}
		</div>
	{/if}

	{#if days.length}
		<div class="agenda">
			{#each days as day (day.date)}
				{#if day.heading}<h2 class="action">{day.heading}</h2>{/if}
				<div class="day">
					<div class="date caption">
						{DAY_SHORT[weekdayOf(day.date)]}
						<span class="num action" class:now={day.date === data.today} aria-current={day.date === data.today ? 'date' : undefined}>{Number(day.date.slice(8))}</span>
					</div>
					<div class="list">
						{#each day.rows as row (keyOf(row.o))}
							<HealthRow {row} {busy} onopen={() => openEvent(row)} ongive={() => giveNow(row)} />
						{/each}
					</div>
				</div>
			{/each}
		</div>
	{:else}
		<div class="empty">
			<p class="title">Подій немає</p>
			<p class="muted">Додайте таблетку чи вакцину кнопкою «+».</p>
		</div>
	{/if}
</div>

<!-- Під шторкою кнопка лише прозора, а не прибрана: інакше після закриття фокусу нема куди повернутися. -->
<button type="button" class="fab" class:away={target} aria-label="Додати таблетку чи вакцину" onclick={() => (target = { mode: 'new' })}>+</button>

<form bind:this={giveForm} method="POST" action="?/healthGive" hidden use:enhance={give}>
	{#if giving}<HealthKey of={giving.key} />{/if}
	<input type="hidden" name="givenDate" value={data.today} />
</form>

<HealthSheets bind:target today={data.today} ondone={show} />

{#if notice}
	<div class="toast body" class:is-error={notice.error}>
		<span role={notice.error ? 'alert' : 'status'}>{notice.text}</span>
		{#if notice.undoId}
			<form method="POST" action="?/healthUndo" use:enhance={undo}>
				<input type="hidden" name="undoId" value={notice.undoId} />
				<button class="link" disabled={busy}>Скасувати</button>
			</form>
		{/if}
	</div>
{/if}

<style>
	h1, h2 { margin: 0; }
	.health { flex: 1; display: flex; flex-direction: column; gap: var(--space-3); padding-bottom: 88px; }
	nav { display: grid; grid-template-columns: var(--tap-min) 1fr var(--tap-min); align-items: center; text-align: center; gap: var(--space-1); }
	.arrow { width: var(--tap-min); height: var(--tap-min); display: grid; place-items: center; border-radius: 50%; color: inherit; font-size: 24px; text-decoration: none; }
	.arrow:active { background: var(--line); }
	.list { display: grid; gap: var(--space-1); min-width: 0; }
	.agenda { display: grid; gap: var(--space-2); }
	.agenda h2 { margin-top: var(--space-2); }
	.day { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: var(--space-2); }
	.date { align-self: start; padding-top: var(--space-1); text-align: center; color: var(--ink-muted); }
	.num { width: 36px; height: 36px; margin: 0 auto; display: grid; place-items: center; border-radius: 50%; color: var(--ink); }
	.num.now { background: var(--cone); color: var(--on-cone); }
	.empty { margin: auto 0; display: flex; flex-direction: column; gap: var(--space-3); }
	/* Колонка завширшки до 480px стоїть по центру, кнопка тримається її правого краю. */
	.fab { position: fixed; z-index: 2; right: max(var(--space-4), calc(50% - 240px + var(--space-4))); bottom: calc(env(safe-area-inset-bottom) + var(--space-4)); width: var(--tap-primary); height: var(--tap-primary); border: 0; border-radius: 50%; padding: 0; background: var(--petal); color: var(--on-petal); font-size: 32px; line-height: 1; cursor: pointer; }
	.fab:active { background: var(--petal-pressed); }
	.fab.away { opacity: 0; }
	.toast { position: fixed; z-index: 10; left: 50%; top: calc(env(safe-area-inset-top) + var(--space-2)); transform: translateX(-50%); width: calc(100% - 2 * var(--space-4)); max-width: calc(480px - 2 * var(--space-4)); display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); min-height: 52px; background: var(--surface); border: 2px solid var(--leaf); color: var(--leaf); border-radius: var(--radius-md); padding: var(--space-1) var(--space-4); }
	.toast.is-error { border-color: var(--danger); color: var(--danger); }
</style>
