<script lang="ts">
	// Вісім сходинок етапів 0–7; пройдені темні, поточна жовта. Тап веде в «Етапи».
	import { STAGES } from '../training/stages';

	let { stage }: { stage: number } = $props();
</script>

<a class="steps" href="/alone/stages" aria-label="Усі етапи">
	{#each STAGES as s (s.n)}
		<i class:done={s.n < stage} class:now={s.n === stage} style="height:{20 + s.n * 3}px">{s.n}</i>
	{/each}
</a>

<style>
	.steps { display: grid; grid-template-columns: repeat(8, 1fr); gap: 4px; align-items: end; width: 100%; flex: none; text-decoration: none; }
	i { display: grid; place-items: center; border-radius: 6px 6px 2px 2px; background: var(--line); font-style: normal; font-size: 13px; line-height: 1; font-weight: 600; color: var(--ink-muted); }
	i.done { background: var(--cone); color: var(--on-cone); }
	i.now { background: var(--petal); color: var(--on-petal); }
</style>
