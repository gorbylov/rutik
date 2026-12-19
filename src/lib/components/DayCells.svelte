<script lang="ts">
	// Комірки дня: записані прогулянки й приблизний час наступних.
	import PersonBadge from './PersonBadge.svelte';
	import type { CellView, WalkView } from '#lib/server/walks/view.ts';
	import { walkLabel } from '#lib/walks/accidents.ts';
	import { marks } from '#lib/walks/format.ts';

	let { cells, now, freshId = null, onedit }: {
		cells: CellView[]; now: number; freshId?: number | null; onedit: (walk: WalkView) => void;
	} = $props();
</script>

<div class="cells">
	{#each cells as cell, i (cell.kind === 'walk' ? `w${cell.walk.id}` : `e${i}`)}
		{#if cell.kind === 'walk'}
			<button type="button" class="cell" class:fresh={cell.walk.id === freshId} aria-label={walkLabel(cell.walk)} onclick={() => onedit(cell.walk)}>
				<span class="action">{cell.walk.time}</span>
				<span class="caption muted">{cell.walk.userName}</span>
				{#if marks(cell.walk)}
					<span class="marks">{marks(cell.walk)}</span>
				{:else}
					<span class="caption muted">без справ</span>
				{/if}
			</button>
		{:else if cell.kind === 'expected'}
			{@const late = now > Date.parse(cell.at)}
			<div class="cell is-empty" class:is-late={late}>
				<span class="action when">≈ {cell.time}</span>
				{#if cell.who}
					<span class="caption who-line"><PersonBadge name={cell.who} mine={cell.mine} size="mini" /><span class="who-name">{cell.mine ? 'ти' : cell.who}</span></span>
				{/if}
				<span class="caption">{late ? 'вже час' : 'очікуємо'}</span>
			</div>
		{:else}
			<div class="cell is-empty">
				<span class="action">—</span>
				<span class="caption">сьогодні вже ні</span>
			</div>
		{/if}
	{/each}
</div>

<style>
	.cells { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-2); margin-top: var(--space-2); }
	.cell { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-height: 92px; padding: var(--space-2); border-radius: var(--radius-md); border: 2px solid transparent; background: var(--surface); color: inherit; text-align: left; cursor: pointer; }
	.is-empty { background: none; border: 2px dashed var(--control-border); color: var(--ink-muted); cursor: default; }
	.is-late { border-color: var(--late); color: var(--late); }
	/* Час не переноситься: другий рядок робив би комірку вищою, а головна має вміщатися на екран. */
	.when { white-space: nowrap; }
	.who-line { display: flex; align-items: center; gap: var(--space-1); min-width: 0; max-width: 100%; }
	.who-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.marks { overflow-wrap: anywhere; }
	.fresh { animation: appear 150ms ease-out; }
	@keyframes appear { from { opacity: 0; transform: translateY(-4px); } }
	@media (prefers-reduced-motion: reduce) { .fresh { animation: none; } }
</style>
