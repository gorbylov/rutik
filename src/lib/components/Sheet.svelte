<script lang="ts">
	// Шторка знизу на основі <dialog>: Escape, утримання й повернення фокуса дає браузер.
	import type { Snippet } from 'svelte';

	let { open = $bindable(false), label, children }: { open?: boolean; label: string; children: Snippet } = $props();
	let dialog: HTMLDialogElement | undefined = $state();

	$effect(() => {
		if (!dialog) return;
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});
</script>

<dialog
	bind:this={dialog}
	aria-label={label}
	onclose={() => (open = false)}
	onclick={(e) => { if (e.target === dialog) open = false; }}
>
	{#if open}
		<div class="sheet">{@render children()}</div>
	{/if}
</dialog>

<style>
	dialog { width: 100%; max-width: 480px; margin: auto auto 0; padding: 0; border: 0; background: transparent; color: inherit; }
	dialog::backdrop { background: rgb(0 0 0 / 0.45); }
	.sheet { background: var(--surface); border-radius: var(--radius-md) var(--radius-md) 0 0; padding: var(--space-6) var(--space-4) var(--space-8); display: flex; flex-direction: column; gap: var(--space-4); }
</style>
