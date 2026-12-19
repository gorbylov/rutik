<script lang="ts">
	// Кружечок з першою літерою імені; темний для того, хто дивиться.
	let { name, mine, size = 'full', ground = false }: { name: string; mine: boolean; size?: 'mini' | 'full'; ground?: boolean } = $props();
</script>

<span class="badge {size}" class:mine class:ground class:action={size === 'full'} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>

<style>
	.badge { border-radius: 50%; display: inline-grid; place-items: center; flex: none; background: var(--surface); color: var(--ink); border: 2px solid var(--control-border); }
	.badge.ground { background: var(--ground); }
	.badge.mine { background: var(--cone); color: var(--on-cone); border-color: var(--cone); }
	.full { width: 40px; height: 40px; }
	.mini { width: 18px; height: 18px; font-size: 10px; line-height: 1; font-weight: 600; }
</style>
