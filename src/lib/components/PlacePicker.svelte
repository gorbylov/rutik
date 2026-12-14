<script lang="ts">
	// Де саме сталося: одне з трьох місць. Значення йде у форму прихованим полем.
	import { PLACES, placeName, type Place } from '#lib/walks/accidents.ts';

	let { name = 'place', value = $bindable('floor') }: { name?: string; value?: Place } = $props();
</script>

<div class="places" role="radiogroup" aria-label="Де саме">
	<input type="hidden" {name} {value} />
	{#each PLACES as place}
		<button type="button" class="place label" role="radio" aria-checked={place === value} onclick={() => (value = place)}>{placeName(place)}</button>
	{/each}
</div>

<style>
	.places { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-2); }
	.place { min-height: var(--tap-min); padding: 0 var(--space-2); border-radius: var(--radius-pill); border: 2px solid var(--control-border); background: none; color: var(--ink-muted); cursor: pointer; }
	.place[aria-checked='true'] { border-color: var(--danger); background: var(--danger); color: var(--on-cone); }
</style>
