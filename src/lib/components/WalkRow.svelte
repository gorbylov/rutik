<script lang="ts">
	import type { WalkView } from '#lib/server/walks/view.ts';
	import { marks, marksLabel } from '#lib/walks/format.ts';

	let { walk, onedit, fresh = false }: { walk: WalkView; onedit: (walk: WalkView) => void; fresh?: boolean } = $props();
</script>

<div class="row" class:fresh>
	<span class="body-strong">{walk.time}</span>
	<span class="who body">{walk.userName}</span>
	{#if marks(walk)}
		<span class="marks" role="img" aria-label={marksLabel(walk)}>{marks(walk)}</span>
	{:else}
		<span class="caption muted">без справ</span>
	{/if}
	<button type="button" class="link label" aria-label="Змінити прогулянку о {walk.time}" onclick={() => onedit(walk)}>Змінити</button>
</div>

<style>
	.row { display: flex; gap: var(--space-3); align-items: center; min-height: var(--tap-min); padding: var(--space-1) 0; border-top: 1px solid var(--line); }
	.row:first-child { border-top: 0; }
	.who { flex: 1; }
	.marks { max-width: 10em; text-align: right; overflow-wrap: anywhere; }
	.fresh { animation: appear 150ms ease-out; }
	@keyframes appear { from { opacity: 0; transform: translateY(-4px); } }
	@media (prefers-reduced-motion: reduce) { .fresh { animation: none; } }
</style>
