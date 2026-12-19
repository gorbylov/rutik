<script lang="ts">
	// Кружечок з першою літерою імені; темний для того, хто дивиться.
	let { name, mine, size = 'full' }: { name: string; mine: boolean; size?: 'mini' | 'full' } = $props();
</script>

<span class="badge {size}" class:mine aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>

<style>
	.badge { border-radius: 50%; display: inline-grid; place-items: center; flex: none; background: var(--surface); color: var(--ink); border: 2px solid var(--control-border); }
	.badge.mine { background: var(--cone); color: var(--on-cone); border-color: var(--cone); }
	.full { width: 40px; height: 40px; }
	.mini { width: 18px; height: 18px; font-size: 10px; line-height: 1; font-weight: 600; }
</style>
