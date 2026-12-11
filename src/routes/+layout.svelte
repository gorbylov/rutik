<script lang="ts">
	import '../../docs/design-system/tokens.css';
	import '../app.css';
	import { onMount } from 'svelte';
	import { navigating } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// Прелоадер намальований у app.html; прибираємо його, щойно застосунок запустився.
	onMount(() => document.getElementById('preloader')?.remove());
</script>

<svelte:head>
	<title>Рутік</title>
</svelte:head>

{#if navigating.to}<div class="nav-progress" role="status" aria-label="Завантаження"></div>{/if}

<main class="column">
	{@render children()}
</main>

<style>
	/* Смужка вгорі під час переходу між сторінками. */
	.nav-progress { position: fixed; top: 0; left: 0; right: 0; height: 3px; z-index: 900; background: var(--petal); transform-origin: left; animation: nav-progress 1.2s ease-out infinite; }
	@keyframes nav-progress { from { transform: scaleX(0); } to { transform: scaleX(1); } }
</style>
