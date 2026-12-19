<script lang="ts">
	// Кнопка-аватар і меню профілю: «Графік», «Історія» та «Вийти».
	import type { SessionUser } from '#lib/server/auth/session.ts';
	import Sheet from './Sheet.svelte';

	let { user }: { user: SessionUser } = $props();
	let open = $state(false);
	let photoFailed = $state(false);
</script>

<button type="button" class="avatar action" aria-label="Акаунт: {user.displayName}" onclick={() => (open = true)}>
	{#if user.pictureUrl && !photoFailed}
		<img src={user.pictureUrl} alt="" referrerpolicy="no-referrer" onerror={() => (photoFailed = true)} />
	{:else}
		{user.displayName.slice(0, 1).toUpperCase()}
	{/if}
</button>

<Sheet bind:open label="Меню профілю">
	<div class="action">{user.displayName}</div>
	<a class="btn btn-block action" href="/schedule" onclick={() => (open = false)}>Графік</a>
	<a class="btn btn-block action" href="/history" onclick={() => (open = false)}>Історія</a>
	<form method="POST" action="/logout">
		<button class="btn btn-block action">Вийти</button>
	</form>
	<button type="button" class="link body" onclick={() => (open = false)}>Скасувати</button>
</Sheet>

<style>
	.avatar { width: var(--tap-min); height: var(--tap-min); flex: none; border-radius: 50%; border: 0; padding: 0; background: var(--cone); color: var(--on-cone); cursor: pointer; overflow: hidden; }
	.avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
</style>
