<script lang="ts">
	// Лічильник 0–9: один натиск змінює число на одиницю. Значення йде у форму прихованим полем.
	// angry: «сердитий» вигляд для запису «вдома».
	let { name, emoji, label, value = $bindable(0), max = 9, angry = false }: {
		name: string; emoji: string; label: string; value?: number; max?: number; angry?: boolean;
	} = $props();
</script>

<div class="stepper" class:is-zero={value === 0} class:is-angry={angry && value > 0} role="group" aria-label={label}>
	<input type="hidden" {name} {value} />
	<span class="what action">{emoji} <span class="name">{label}</span></span>
	<button type="button" class="step" aria-label="менше: {label}" disabled={value <= 0} onclick={() => (value -= 1)}>−</button>
	<span class="count action" aria-live="polite">{value}</span>
	<button type="button" class="step" aria-label="більше: {label}" disabled={value >= max} onclick={() => (value += 1)}>+</button>
</div>

<style>
	.stepper { display: flex; align-items: center; gap: var(--space-2); min-height: 56px; padding: var(--space-1) var(--space-1) var(--space-1) var(--space-6); border-radius: var(--radius-pill); border: 2px solid var(--petal); background: var(--petal); color: var(--on-petal); }
	.what { flex: 1; }
	.count { min-width: 2ch; text-align: center; font-variant-numeric: tabular-nums; }
	.step { width: var(--tap-min); height: var(--tap-min); flex: none; border-radius: var(--radius-pill); border: 2px solid currentColor; background: transparent; color: inherit; font-size: 24px; line-height: 1; cursor: pointer; }
	.step:disabled { opacity: 0.35; cursor: default; }
	.is-angry { background: var(--danger); border-color: var(--danger); color: var(--on-cone); }
	.is-zero { background: var(--ground); border-color: var(--control-border); color: var(--ink-muted); }
	.is-zero .name { text-decoration: line-through; }
</style>
