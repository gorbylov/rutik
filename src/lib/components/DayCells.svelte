<script lang="ts">
	// Комірки дня: записані прогулянки й приблизний час наступних.
	import type { CellView, WalkView } from '#lib/server/walks/view.ts';
	import { marks, marksLabel } from '#lib/walks/format.ts';

	let { cells, now, freshId = null, onedit }: {
		cells: CellView[]; now: number; freshId?: number | null; onedit: (walk: WalkView) => void;
	} = $props();
</script>

<div class="cells">
	{#each cells as cell, i (cell.kind === 'walk' ? `w${cell.walk.id}` : `e${i}`)}
		{#if cell.kind === 'walk'}
			<button type="button" class="cell" class:fresh={cell.walk.id === freshId} aria-label="Змінити прогулянку о {cell.walk.time}" onclick={() => onedit(cell.walk)}>
				<span class="action">{cell.walk.time}</span>
				<span class="caption muted">{cell.walk.userName}</span>
				{#if marks(cell.walk)}
					<span class="marks" role="img" aria-label={marksLabel(cell.walk)}>{marks(cell.walk)}</span>
				{:else}
					<span class="caption muted">без справ</span>
				{/if}
			</button>
		{:else if cell.kind === 'expected'}
			{@const late = now > Date.parse(cell.at)}
			<div class="cell is-empty" class:is-late={late}>
				<span class="action">≈ {cell.time}</span>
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
	.cells { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-2); margin-top: var(--space-2); }
	.cell { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-height: 92px; padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); border: 2px solid transparent; background: var(--surface); color: inherit; text-align: left; cursor: pointer; }
	.is-empty { background: none; border: 2px dashed var(--control-border); color: var(--ink-muted); cursor: default; }
	.is-late { border-color: var(--late); color: var(--late); }
	.marks { overflow-wrap: anywhere; }
	.fresh { animation: appear 150ms ease-out; }
	@keyframes appear { from { opacity: 0; transform: translateY(-4px); } }
	@media (prefers-reduced-motion: reduce) { .fresh { animation: none; } }
</style>
