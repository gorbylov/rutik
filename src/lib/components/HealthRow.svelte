<script lang="ts">
	// Картка події в списку: дотик відкриває її, кружечок записує «дано».
	import { GIVEN_LABEL } from '#lib/health/form.ts';
	import { KIND_EMOJI, type Row } from '#lib/health/status.ts';

	let { row, busy = false, onopen, ongive }: { row: Row; busy?: boolean; onopen: () => void; ongive: () => void } = $props();
	const { o, status } = $derived(row);
</script>

<div class="line {status}">
	<button type="button" class="text" onclick={onopen}>
		<span class="name body-strong">{KIND_EMOJI[o.kind]} {o.title}</span>
		<span class="caption">{row.caption}</span>
	</button>
	{#if status === 'due' || status === 'late'}
		<button type="button" class="check" aria-disabled={busy} aria-label="{GIVEN_LABEL[o.kind]}: {o.title}" onclick={ongive}></button>
	{:else if status === 'done'}
		<span class="check" aria-hidden="true">✓</span>
	{/if}
</div>

<style>
	.line { display: flex; align-items: center; background: var(--surface); border: 2px solid transparent; border-radius: var(--radius-md); }
	.line.due { border-color: var(--ink); }
	.line.late { border-color: var(--late); }
	.done .text, .missed .text { color: var(--ink-muted); }
	.done .name { text-decoration: line-through; }
	.text { flex: 1; min-width: 0; min-height: 52px; border: 0; border-radius: var(--radius-md); background: none; text-align: left; padding: var(--space-1) var(--space-3); cursor: pointer; }
	.text:active { background: var(--line); }
	.text span { display: block; overflow-wrap: anywhere; }
	.check { width: var(--tap-min); height: var(--tap-min); flex: none; margin-right: var(--space-1); border: 0; border-radius: 50%; padding: 0; background: none; display: grid; place-items: center; color: var(--leaf); font-weight: 600; }
	button.check { cursor: pointer; }
	button.check::before { content: ''; width: 28px; height: 28px; border-radius: 50%; border: 2px solid currentColor; }
	button.check:active { background: var(--line); }
	button.check[aria-disabled='true'] { opacity: 0.35; }
</style>
