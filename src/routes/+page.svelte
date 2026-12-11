<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { refreshWhenReachable } from '#lib/client/refresh.ts';
	import EditSheet from '#lib/components/EditSheet.svelte';
	import ProfileMenu from '#lib/components/ProfileMenu.svelte';
	import Stepper from '#lib/components/Stepper.svelte';
	import WalkRow from '#lib/components/WalkRow.svelte';
	import type { WalkView } from '#lib/server/walks/view.ts';
	import { sinceText } from '#lib/walks/format.ts';
	import type { PageProps } from './$types';

	const DEFAULT_PEE = 2;
	const DEFAULT_POO = 1;

	let { data }: PageProps = $props();

	let pee = $state(DEFAULT_PEE);
	let poo = $state(DEFAULT_POO);
	let editing: WalkView | null = $state(null);
	let now = $state(Date.now());
	let notice: { text: string; error: boolean } | null = $state(null);
	let freshId: number | null = $state(null);
	let busy = $state(false);
	let noticeTimer: ReturnType<typeof setTimeout> | undefined;

	const late = $derived(now > Date.parse(data.nextAt));
	const sincePee = $derived(data.lastPeeAt ? sinceText(now - Date.parse(data.lastPeeAt)) : null);

	function show(text: string, error = false) {
		notice = { text, error };
		clearTimeout(noticeTimer);
		noticeTimer = setTimeout(() => (notice = null), 3500);
	}

	// Час іде: раз на 30 секунд оновлюємо «N хв тому» й дані; при поверненні на вкладку одразу.
	$effect(() => {
		const refresh = () => {
			if (document.visibilityState !== 'visible') return;
			now = Date.now();
			// Спершу перевіряємо, чи сервер відповідає: невдале оновлення даних замінило б застосунок сторінкою помилки.
			if (!editing) void refreshWhenReachable({ fetchFn: fetch, invalidate: invalidateAll, goToLogin: () => location.assign('/login') });
		};
		const timer = setInterval(refresh, 30_000);
		document.addEventListener('visibilitychange', refresh);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', refresh);
		};
	});
</script>

<div class="topbar">
	<div class="brand">
		<span class="logo-round"><img src="/rutik.gif" alt="" /></span>
		<h1 class="title">Рутік</h1>
	</div>
	{#if data.user}<ProfileMenu user={data.user} />{/if}
</div>

<section class="hero" aria-label="Остання прогулянка">
	<div class="label">Остання прогулянка</div>
	{#if data.last}
		<div class="time">{data.last.time}</div>
		<div class="caption">{data.last.ago}, {data.last.userName}, {data.last.marksText}</div>
	{:else}
		<div class="title none">Ще не гуляли</div>
	{/if}
</section>

<p class="title" class:late>
	{#if sincePee}
		Малявка не пісяна<br />{sincePee}
	{:else}
		Малявка ще не пісяла
	{/if}
</p>

<form
	method="POST"
	action="?/walk"
	class="stack"
	use:enhance={() => {
		busy = true;
		return async ({ result, update }) => {
			busy = false;
			if (result.type === 'success') {
				const done = result.data as { created: boolean; time: string };
				pee = DEFAULT_PEE;
				poo = DEFAULT_POO;
				await update({ reset: false });
				now = Date.now();
				if (done.created) {
					freshId = data.today.at(-1)?.id ?? null;
					show(`Записано о ${done.time}`);
				} else {
					show('Прогулянку вже записано хвилину тому.', true);
				}
			} else if (result.type === 'failure') {
				show(String((result.data as { message?: string })?.message ?? 'Не вдалося зберегти.'), true);
			} else {
				show("Не вдалося зберегти. Перевірте з'єднання і натисніть ще раз.", true);
			}
		};
	}}
>
	<div class="steppers">
		<Stepper name="pee" emoji="💦" label="пісь" bind:value={pee} />
		<Stepper name="poo" emoji="💩" label="как" bind:value={poo} />
	</div>
	<button class="btn btn-primary action" disabled={busy}>Рутік вигуляна</button>
</form>

<section>
	<h2 class="label muted">Сьогодні {data.today.length} з 3</h2>
	{#if data.today.length}
		<div class="rows">
			{#each data.today as walk (walk.id)}
				<WalkRow {walk} fresh={walk.id === freshId} onedit={(w) => (editing = w)} />
			{/each}
		</div>
	{:else}
		<p class="body muted">Сьогодні ще не гуляли.</p>
	{/if}
</section>

<EditSheet bind:walk={editing} maxLocalInput={data.maxLocalInput} />

{#if notice}
	<div class="toast body" class:is-error={notice.error} role="status">{notice.text}</div>
{/if}

<style>
	h1, h2 { margin: 0; }
	.brand { display: flex; align-items: center; gap: var(--space-3); }
	.logo-round { width: 72px; height: 72px; flex: none; border-radius: 50%; overflow: hidden; }
	/* кадр 300×300 навколо квітки з ролика 640×360 */
	.logo-round img { display: block; height: 86.4px; margin: -2.4px 0 0 -41.3px; }
	.hero { background: var(--cone); color: var(--on-cone); border-radius: var(--radius-lg); padding: var(--space-6); }
	.hero .label, .hero .caption { color: var(--on-cone-muted); }
	.hero .time { margin: var(--space-2) 0; }
	.hero .none { margin-top: var(--space-2); }
	.toast { position: fixed; left: 50%; bottom: var(--space-4); transform: translateX(-50%); width: calc(100% - 2 * var(--space-4)); max-width: calc(480px - 2 * var(--space-4)); background: var(--surface); border: 2px solid var(--leaf); color: var(--leaf); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); }
	.toast.is-error { border-color: var(--danger); color: var(--danger); }
</style>
