<script lang="ts">
	// Кнопка-аватар і меню профілю: «Здоров’я», «Сам удома», «Історія» та «Вийти».
	import type { SessionUser } from '#lib/server/auth/session.ts';
	import Sheet from './Sheet.svelte';

	let { user }: { user: SessionUser } = $props();
	let open = $state(false);
	let photoFailed = $state(false);
	// Позначки «нове», поки розділ не відкривали; на сервері localStorage немає.
	let freshHealth = $state(false);
	let freshAlone = $state(false);
	$effect(() => {
		try {
			freshHealth = localStorage.getItem('rutik:health-seen') === null;
			freshAlone = localStorage.getItem('rutik:alone-seen') === null;
		} catch {
			freshHealth = freshAlone = false;
		}
	});
	const fresh = $derived(freshHealth || freshAlone);
</script>

<button type="button" class="avatar action" class:has-new={fresh} aria-label="Акаунт: {user.displayName}{fresh ? ', є нове' : ''}" onclick={() => (open = true)}>
	{#if user.pictureUrl && !photoFailed}
		<img src={user.pictureUrl} alt="" referrerpolicy="no-referrer" onerror={() => (photoFailed = true)} />
	{:else}
		{user.displayName.slice(0, 1).toUpperCase()}
	{/if}
	{#if fresh}<span class="dot"></span>{/if}
</button>

<Sheet bind:open label="Меню профілю">
	<div class="action">{user.displayName}</div>
	<a class="btn btn-block action" href="/health" onclick={() => (open = false)}>
		Здоров’я{#if freshHealth}<span class="new-tag">нове</span>{/if}
	</a>
	<a class="btn btn-block action alone" href="/alone" onclick={() => (open = false)}>
		<img src="/home-alone.png" alt="" width="36" height="36" />Сам удома{#if freshAlone}<span class="new-tag">нове</span>{/if}
	</a>
	<a class="btn btn-block action" href="/history" onclick={() => (open = false)}>Історія</a>
	<form method="POST" action="/logout">
		<button class="btn btn-block action">Вийти</button>
	</form>
	<button type="button" class="link body" onclick={() => (open = false)}>Скасувати</button>
</Sheet>

<style>
	.avatar { position: relative; width: var(--tap-min); height: var(--tap-min); flex: none; border-radius: 50%; border: 0; padding: 0; background: var(--cone); color: var(--on-cone); cursor: pointer; }
	.avatar img { display: block; width: 100%; height: 100%; object-fit: cover; border-radius: 50%; }
	.avatar.has-new { box-shadow: 0 0 0 3px var(--petal); }
	.dot { position: absolute; top: -3px; right: -3px; width: 16px; height: 16px; border-radius: 50%; background: var(--petal); border: 3px solid var(--ground); }
	.alone img { width: 36px; height: 36px; flex: none; margin-right: var(--space-3); border-radius: 50%; object-fit: cover; }
	.new-tag { margin-left: var(--space-2); font-family: var(--font-text); font-size: 12px; line-height: 18px; font-weight: 600; padding: 0 8px; border-radius: var(--radius-pill); background: var(--petal); color: var(--on-petal); }
</style>
