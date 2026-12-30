// Коротке сповіщення вгорі екрана: скільки воно стоїть і хто може його прибрати. Без DOM, щоб правила були під тестом.
export type Notice = { text: string; undoId: string | null; error: boolean };

const NOTICE_MS = 3500;
const UNDO_MS = 7000;

export function noticeBoard(render: (notice: Notice | null) => void) {
	let current: Notice | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function set(notice: Notice | null) {
		clearTimeout(timer);
		current = notice;
		render(notice);
	}
	return {
		show(text: string, undoId: string | null = null, error = false) {
			set({ text, undoId, error });
			timer = setTimeout(() => set(null), undoId ? UNDO_MS : NOTICE_MS);
		},
		/** Прибирає саме це сповіщення; новіше лишається. */
		dismiss(notice: Notice) {
			if (current === notice) set(null);
		},
		stop: () => clearTimeout(timer)
	};
}
