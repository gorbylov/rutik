<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import PersonBadge from '#lib/components/PersonBadge.svelte';
	import { DAY_FULL, DAY_SHORT, SLOT_LABELS, nextPerson, weekTotals, whoOf } from '#lib/walks/schedule.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const meId = $derived(data.user?.id ?? 0);
	const totals = $derived(weekTotals(data.cells, data.people));
	let busy = $state(false);
	let status: { ok: boolean; text: string } | null = $state(null);
	const slots = [0, 1, 2] as const;

	function ownerId(weekday: number, slot: number): number | null {
		return data.cells.find((c) => c.weekday === weekday && c.slot === slot)?.userId ?? null;
	}
</script>

<svelte:head>
	<title>Графік · Рутік</title>
</svelte:head>

<div class="topbar">
	<h1 class="title">Графік</h1>
	<a class="btn btn-small label" href="/">Назад</a>
</div>

<p class="body muted">Хто веде Рут у кожну прогулянку. Торкніться клітинки, щоб передати її іншому. Графік повторюється щотижня.</p>

{#if data.people.length === 0}
	<p class="body muted">Ще немає жодного акаунта.</p>
{:else}
	<div class="grid">
		<span></span>
		{#each DAY_SHORT as day, i}
			<span class="day label" class:is-today={i === data.today}>{day}</span>
		{/each}
		{#each slots as slot}
			<span class="slot-name caption">{SLOT_LABELS[slot]}</span>
			{#each DAY_SHORT as _, weekday}
				{@const who = whoOf(data.cells, data.people, meId, weekday, slot)}
				{@const target = nextPerson(data.people, ownerId(weekday, slot))}
				<form
					method="POST"
					action="?/set"
					use:enhance={({ cancel, formElement }) => {
						// Поки попередній запит іде, нове надсилання не потрібне.
						if (busy) return cancel();
						busy = true;
						status = null;
						const button = formElement.querySelector('button');
						return async ({ result, update }) => {
							// busy знімаємо лише після всіх очікувань, щоб швидкий другий дотик не надіслав застарілу ціль.
							try {
								if (result.type === 'success') {
									const name = data.people.find((p) => p.id === (result.data as { userId: number }).userId)?.name ?? '';
									status = { ok: true, text: `Збережено: ${DAY_FULL[weekday]}, ${SLOT_LABELS[slot]}: ${name}` };
									const hadFocus = document.activeElement === button;
									await update({ reset: false });
									// Після успішної дії SvelteKit скидає фокус на початок сторінки; повертаємо його на клітинку.
									if (hadFocus) setTimeout(() => button?.focus({ preventScroll: true }));
								} else if (result.type === 'redirect') {
									// Сесія скінчилась: SvelteKit веде на вхід, повідомлення про збій не потрібне.
									await update();
								} else {
									// Збій мережі чи сервера: сторінку помилки не показуємо, лише рядок під таблицею.
									status = { ok: false, text: 'Не вдалося зберегти. Спробуйте ще раз.' };
									// update() не перезавантажує дані, а застарілий прихований userId знову б не пройшов: беремо свіжі.
									if (result.type === 'failure') await invalidateAll();
								}
							} finally {
								busy = false;
							}
						};
					}}
				>
					<input type="hidden" name="weekday" value={weekday} />
					<input type="hidden" name="slot" value={slot} />
					<input type="hidden" name="userId" value={target?.id} />
					<button
						class="pick action"
						class:mine={who?.mine}
						class:other={who && !who.mine}
						class:is-next={data.next.weekday === weekday && data.next.slot === slot}
						aria-disabled={busy}
						aria-label="{DAY_FULL[weekday]}, {SLOT_LABELS[slot]}: {who?.name ?? 'нічия'}. Змінити"
					>{who ? who.name.slice(0, 1).toUpperCase() : '·'}</button>
				</form>
			{/each}
		{/each}
	</div>

	<div class="legend label">
		{#each data.people as p (p.id)}
			<span><PersonBadge name={p.name} mine={p.id === meId} size="mini" />{p.name}</span>
		{/each}
		<span class="muted">жовта рамка: наступна прогулянка</span>
	</div>

	<div class="totals">
		<div class="label">На тиждень: {totals.map((t) => `${t.name} ${t.count}`).join(', ')}</div>
		<div class="bar" aria-hidden="true">
			{#each totals as t (t.id)}
				<i class:mine={t.id === meId} style="width:{(t.count / 21) * 100}%"></i>
			{/each}
		</div>
	</div>

	<p class="status label" class:danger={status && !status.ok} role="status">{status?.text ?? ''}</p>
{/if}

<style>
	h1 { margin: 0; }
	.grid { display: grid; grid-template-columns: 44px repeat(7, 1fr); gap: var(--space-1); align-items: center; }
	.grid form { display: contents; }
	.day { text-align: center; padding: 4px 0; border-radius: var(--radius-sm); }
	.day.is-today { background: var(--cone); color: var(--on-cone); }
	.slot-name { color: var(--ink-muted); }
	.pick { position: relative; height: 48px; border-radius: var(--radius-sm); cursor: pointer; padding: 0; display: grid; place-items: center; transition: transform 80ms; background: none; border: 2px dashed var(--control-border); color: var(--ink-muted); }
	.pick:active { transform: scale(0.92); }
	.pick.other { background: var(--surface); color: var(--ink); border: 2px solid var(--control-border); }
	.pick.mine { background: var(--cone); color: var(--on-cone); border: 2px solid var(--cone); }
	.pick.is-next { outline: 3px solid var(--petal); outline-offset: 1px; }
	.pick:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
	.pick[aria-disabled='true'] { opacity: 0.6; }
	.legend { display: flex; flex-wrap: wrap; gap: var(--space-3) var(--space-4); align-items: center; }
	.legend span { display: inline-flex; align-items: center; gap: var(--space-2); }
	.totals { background: var(--surface); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); }
	.bar { display: flex; height: 12px; border-radius: var(--radius-pill); overflow: hidden; border: 2px solid var(--control-border); }
	.bar i { display: block; height: 100%; background: var(--surface); }
	.bar i.mine { background: var(--cone); }
	.status { color: var(--leaf); min-height: 20px; }
	.status.danger { color: var(--danger); }
</style>
