import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type Notice, noticeBoard } from './notices';

let shown: Notice | null;
let board: ReturnType<typeof noticeBoard>;
beforeEach(() => {
	vi.useFakeTimers();
	shown = null;
	board = noticeBoard((n) => (shown = n));
});
afterEach(() => {
	vi.useRealTimers();
});

test('a plain message stays 3.5 s, one with undo 7 s', () => {
	board.show('Записано о 14:10');
	expect(shown).toEqual({ text: 'Записано о 14:10', undoId: null, error: false });
	vi.advanceTimersByTime(3500);
	expect(shown).toBeNull();
	board.show('Записано.', 'u1');
	vi.advanceTimersByTime(6999);
	expect(shown).toMatchObject({ undoId: 'u1' });
	vi.advanceTimersByTime(1);
	expect(shown).toBeNull();
});
test('a newer message gets its full time', () => {
	board.show('перше');
	vi.advanceTimersByTime(3000);
	board.show('друге', null, true);
	vi.advanceTimersByTime(3000);
	expect(shown).toMatchObject({ text: 'друге', error: true });
});
test('dismissing an old message leaves the newer one', () => {
	board.show('Записано.', 'u1');
	const old = shown!;
	board.show('Видалено.', 'u2');
	board.dismiss(old);
	expect(shown).toMatchObject({ undoId: 'u2' });
	board.dismiss(shown!);
	expect(shown).toBeNull();
});
test('stop: nothing changes after the page is closed', () => {
	const render = vi.fn();
	const other = noticeBoard(render);
	other.show('Записано.');
	other.stop();
	vi.runAllTimers();
	expect(render).toHaveBeenCalledTimes(1);
});
