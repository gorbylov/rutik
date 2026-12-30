import { expect, test } from 'vitest';
import { healthReply } from './healthReply';

test('success carries the undo id and the offer to shift', () => {
	const shift = { planned: '2027-01-26', shifted: '2027-01-30' };
	expect(healthReply({ type: 'success', status: 200, data: { ok: true, undoId: 'u1', shift } })).toEqual({ ok: true, undoId: 'u1', shift });
	expect(healthReply({ type: 'success', status: 200, data: { ok: true } })).toEqual({ ok: true, undoId: null, shift: null });
});
test('a refusal keeps the text of the server; 409 means the data on the screen is old', () => {
	expect(healthReply({ type: 'failure', status: 400, data: { message: 'Впишіть назву.' } })).toEqual({ ok: false, message: 'Впишіть назву.', stale: false });
	expect(healthReply({ type: 'failure', status: 409, data: { message: 'Вже дано: Юра, 09:00' } })).toEqual({ ok: false, message: 'Вже дано: Юра, 09:00', stale: true });
});
test('no connection or a server error: what happened and what to do', () => {
	const message = 'Не вдалося зберегти. Перевірте з’єднання і натисніть ще раз.';
	expect(healthReply({ type: 'error' })).toEqual({ ok: false, message, stale: false });
	expect(healthReply({ type: 'failure', status: 400 })).toEqual({ ok: false, message, stale: false });
});
