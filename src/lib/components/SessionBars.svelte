<script lang="ts">
	// Картка зі стовпчиками найдовшого вдалого виходу за останні 10 сесій етапу.
	import type { SessionView } from '#lib/server/training/overview.ts';
	import { fmtDuration } from '../training/format';

	let { sessions, target }: { sessions: SessionView[]; target: number } = $props();

	let W = $state(0);
	let H = $state(0);
	let hidden = $state(false);
	let sel: number | null = $state(null);

	const xs = $derived(sessions.slice(-10));
	const picked = $derived(sel !== null && xs[sel] ? xs[sel] : xs.at(-1));
	const top = $derived(Math.max(target, ...xs.map((x) => x.longest)) * 1.15);
	const base = $derived(H - 16);
	const y = (v: number) => base - (v / top) * (base - 16);
	const slot = $derived((W - 8) / Math.max(xs.length, 1));
	const bw = $derived(Math.min(30, slot - 6));

	// Підпис ховається, коли під стовпчики лишилося менше 80 px; гістерезис не дає йому блимати.
	$effect(() => {
		if (H > 0) hidden = H < (hidden ? 106 : 80);
	});
</script>

<div class="card">
	<div class="head"><span class="label muted">Найдовший вдалий вихід за сесію</span><span class="caption muted">✕ зриви</span></div>
	<div class="box" bind:clientWidth={W} bind:clientHeight={H}>
		{#if W > 0 && H > 0}
			<svg width={W} height={H} viewBox="0 0 {W} {H}" role="group" aria-label="Найдовший вдалий вихід у кожній сесії етапу; пунктир — ціль етапу">
				<line x1="0" x2={W} y1={y(target)} y2={y(target)} stroke="var(--leaf)" stroke-width="2" stroke-dasharray="5 4" />
				<text class="goal" x={W} y={y(target) - 4} text-anchor="end">ціль {fmtDuration(target)}</text>
				<line x1="0" x2={W} y1={base} y2={base} stroke="var(--line)" />
				{#each xs as x, i (x.id)}
					{@const cx = 4 + i * slot + (slot - bw) / 2}
					{@const v = x.longest}
					<g
						class="bar"
						class:sel={picked === x}
						role="button"
						tabindex="0"
						aria-label="{x.day}: {fmtDuration(v)}"
						onclick={() => (sel = i)}
						onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sel = i; } }}
					>
						<rect x={cx} y={y(v)} width={bw} height={base - y(v)} rx="4" />
						<text x={cx + bw / 2} y={H - 3} text-anchor="middle" class:fail={x.fails > 0}>{x.fails ? `✕${x.fails}` : x.date.slice(8, 10)}</text>
					</g>
				{/each}
			</svg>
		{/if}
	</div>
	{#if picked && !hidden}
		<p class="caption muted">{picked.day} · {fmtDuration(picked.longest)} · виходів {picked.exits.length}, зривів {picked.fails} · {picked.by}</p>
	{/if}
</div>

<style>
	.card { flex: 1; min-height: 0; background: var(--surface); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); display: flex; flex-direction: column; gap: var(--space-2); }
	.head { display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); }
	.box { position: relative; flex: 1; min-height: 0; }
	svg { position: absolute; inset: 0; display: block; }
	text { font-family: var(--font-text); font-size: 11px; fill: var(--ink-muted); }
	text.goal { fill: var(--leaf); font-weight: 600; }
	text.fail { fill: var(--late); font-weight: 600; }
	.bar { cursor: pointer; }
	.bar rect { fill: var(--cone); }
	.bar.sel rect { fill: var(--ray); }
</style>
