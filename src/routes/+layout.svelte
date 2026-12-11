<script lang="ts">
	import '../../docs/design-system/tokens.css';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<title>Рутік</title>
</svelte:head>

<main class="column">
	{@render children()}
</main>
