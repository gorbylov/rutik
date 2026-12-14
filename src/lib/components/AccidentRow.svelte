<script lang="ts">
	// Рядок домашнього запису в історії.
	import type { AccidentView } from '#lib/server/walks/view.ts';
	import { placeInto } from '#lib/walks/accidents.ts';
	import { marks, marksLabel } from '#lib/walks/format.ts';

	let { accident, onedit }: { accident: AccidentView; onedit: (accident: AccidentView) => void } = $props();
</script>

<div class="row">
	<span class="body-strong">{accident.time}</span>
	<span class="who body">{accident.userName}<span class="where caption muted">{placeInto(accident.place)}</span></span>
	<span class="marks" role="img" aria-label={marksLabel(accident)}>{marks(accident)}</span>
	<button type="button" class="link label" aria-label="Змінити запис «вдома» о {accident.time}" onclick={() => onedit(accident)}>Змінити</button>
</div>

<style>
	.row { display: flex; gap: var(--space-3); align-items: center; min-height: var(--tap-min); padding: var(--space-1) 0; border-top: 1px solid var(--line); }
	.row:first-child { border-top: 0; }
	.who { flex: 1; }
	.where { margin-left: var(--space-2); }
	.marks { max-width: 10em; text-align: right; overflow-wrap: anywhere; }
</style>
