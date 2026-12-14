<script lang="ts">
	// Перемикач «вдома» ліворуч від головної кнопки: малопомітний, бо потрібен рідко.
	let { checked = $bindable(false), disabled = false, onchange }: { checked?: boolean; disabled?: boolean; onchange?: (checked: boolean) => void } = $props();
</script>

<button
	type="button"
	class="switch caption"
	role="switch"
	aria-checked={checked}
	aria-label="Сталося вдома"
	{disabled}
	onclick={() => { checked = !checked; onchange?.(checked); }}
>
	<span class="knob" aria-hidden="true"></span>
	<span>{checked ? 'ай-яй-яй' : 'вдома'}</span>
</button>

<style>
	.switch { width: 84px; flex: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-1); padding: 0; border: 0; background: none; color: var(--ink-muted); cursor: pointer; }
	.knob { width: 52px; height: 30px; border-radius: var(--radius-pill); border: 2px solid var(--control-border); background: var(--ground); position: relative; }
	.knob::after { content: ''; position: absolute; top: 2px; left: 2px; width: 22px; height: 22px; border-radius: 50%; background: var(--control-border); transition: transform 120ms ease-out; }
	.switch:disabled { opacity: 0.35; cursor: default; }
	.switch[aria-checked='true'] { color: var(--danger); }
	.switch[aria-checked='true'] .knob { border-color: var(--danger); background: var(--danger); }
	.switch[aria-checked='true'] .knob::after { background: var(--on-cone); transform: translateX(22px); }
	@media (prefers-reduced-motion: reduce) { .knob::after { transition: none; } }
</style>
