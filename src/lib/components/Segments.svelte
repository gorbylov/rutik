<script lang="ts" generics="T extends string">
	// Кілька коротких варіантів в один ряд, обрано один.
	let { label, options, value, onchange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onchange: (value: T) => void } = $props();
</script>

<div class="seg" role="group" aria-label={label}>
	{#each options as [id, text] (id)}
		<button type="button" aria-pressed={id === value} onclick={() => onchange(id)}>{text}</button>
	{/each}
</div>

<style>
	.seg { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: var(--space-2); }
	button { min-width: 0; min-height: var(--tap-min); padding: 0 var(--space-1); border-radius: var(--radius-pill); border: 2px solid var(--control-border); background: var(--ground); cursor: pointer; }
	button:active { background: var(--line); }
	button[aria-pressed='true'] { background: var(--cone); color: var(--on-cone); border-color: var(--cone); }
</style>
