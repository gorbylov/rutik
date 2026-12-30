<script lang="ts">
	// Сповіщення вгорі екрана, за потреби зі «Скасувати» (?/healthUndo). Сторінка викликає show через bind:this.
	import { enhance, type SubmitFunction } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { healthReply } from '#lib/client/healthReply.ts';
	import { type Notice, noticeBoard } from '#lib/client/notices.ts';

	let notice: Notice | null = $state.raw(null);
	let undoing = $state(false);
	const board = noticeBoard((n) => (notice = n));

	export function show(text: string, undoId: string | null = null, error = false) {
		board.show(text, undoId, error);
	}

	$effect(() => board.stop);

	const undo: SubmitFunction = ({ cancel }) => {
		if (undoing || !notice) return cancel();
		undoing = true;
		const undone = notice;
		return async ({ result, update }) => {
			try {
				if (result.type === 'redirect') return await update();
				const reply = healthReply(result);
				if (reply.ok) board.dismiss(undone);
				// Збій зв'язку: скасувати ще можна.
				else board.show(reply.message, reply.stale ? null : undone.undoId, true);
				if (reply.ok || reply.stale) await invalidateAll();
			} finally {
				undoing = false;
			}
		};
	};
</script>

{#if notice}
	<div class="toast body" class:is-error={notice.error}>
		<span role={notice.error ? 'alert' : 'status'}>{notice.text}</span>
		{#if notice.undoId}
			<form method="POST" action="?/healthUndo" use:enhance={undo}>
				<input type="hidden" name="undoId" value={notice.undoId} />
				<button class="link" disabled={undoing}>Скасувати</button>
			</form>
		{/if}
	</div>
{/if}

<style>
	/* Вгорі: внизу воно закривало б кнопку запису. */
	.toast { position: fixed; z-index: 10; left: 50%; top: calc(env(safe-area-inset-top) + var(--space-2)); transform: translateX(-50%); width: calc(100% - 2 * var(--space-4)); max-width: calc(480px - 2 * var(--space-4)); display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); min-height: 52px; background: var(--surface); border: 2px solid var(--leaf); color: var(--leaf); border-radius: var(--radius-md); padding: var(--space-1) var(--space-4); }
	.toast.is-error { border-color: var(--danger); color: var(--danger); }
</style>
