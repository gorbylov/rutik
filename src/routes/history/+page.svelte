<script lang="ts">
	import EditSheet from '#lib/components/EditSheet.svelte';
	import WalkRow from '#lib/components/WalkRow.svelte';
	import type { WalkView } from '#lib/server/walks/view.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let editing: WalkView | null = $state(null);
</script>

<svelte:head>
	<title>Історія · Рутік</title>
</svelte:head>

<div class="topbar">
	<h1 class="title">Історія</h1>
	<a class="btn btn-small label" href="/">Назад</a>
</div>

{#each data.days as day}
	<section>
		<h2 class="label muted">{day.title}, {day.count} з 3</h2>
		<div class="rows">
			{#each day.entries as entry (entry.kind + entry.id)}
				{#if entry.kind === 'walk'}<WalkRow walk={entry} onedit={(w) => (editing = w)} />{/if}
			{/each}
		</div>
	</section>
{:else}
	<p class="body muted">Прогулянок ще немає.</p>
{/each}

{#if data.pages > 1}
	<nav class="pager" aria-label="Сторінки історії">
		{#if data.page > 0}
			<a class="btn btn-small label" href="?p={data.page - 1}">Новіші</a>
		{:else}
			<span class="btn btn-small label" aria-disabled="true">Новіші</span>
		{/if}
		<span class="caption muted">{data.page + 1} з {data.pages}</span>
		{#if data.page < data.pages - 1}
			<a class="btn btn-small label" href="?p={data.page + 1}">Давніші</a>
		{:else}
			<span class="btn btn-small label" aria-disabled="true">Давніші</span>
		{/if}
	</nav>
{/if}

<EditSheet bind:walk={editing} maxLocalInput={data.maxLocalInput} />

<style>
	h1, h2 { margin: 0; }
	.pager { display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); }
</style>
