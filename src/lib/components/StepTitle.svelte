<script lang="ts">
	// Заголовок кроку шторки: коли крок міняється, фокус переходить сюди, а не губиться разом із натиснутою кнопкою.
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
	const focus = (node: HTMLElement) => node.focus();
</script>

<div class="title" tabindex="-1" {@attach focus}>{@render children()}</div>

<style>
	.title { outline: none; overflow-wrap: anywhere; }
</style>
