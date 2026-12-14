import { expect, test } from 'vitest';
import { submitOutcome } from './addForm';

test('a saved home record turns the switch off and names the place', () => {
	expect(submitOutcome(true, { type: 'success', data: { created: true, time: '16:30', place: 'sofa' } }))
		.toEqual({ reset: true, fresh: 'accident', notice: { text: 'Записано: на диван о 16:30', error: false } });
});
test('a repeated home record still turns the switch off', () => {
	expect(submitOutcome(true, { type: 'success', data: { created: false, time: '16:30', place: 'sofa' } }))
		.toEqual({ reset: true, fresh: null, notice: { text: 'Запис «вдома» вже зроблено хвилину тому.', error: true } });
});
test('a saved walk and a repeated walk', () => {
	expect(submitOutcome(false, { type: 'success', data: { created: true, time: '09:24' } }))
		.toEqual({ reset: true, fresh: 'walk', notice: { text: 'Записано о 09:24', error: false } });
	expect(submitOutcome(false, { type: 'success', data: { created: false, time: '09:24' } }))
		.toEqual({ reset: true, fresh: null, notice: { text: 'Прогулянку вже записано хвилину тому.', error: true } });
});
test('a rejected or failed request keeps the form as the person left it', () => {
	expect(submitOutcome(true, { type: 'failure', data: { message: 'Позначте, що саме сталося.' } }))
		.toEqual({ reset: false, fresh: null, notice: { text: 'Позначте, що саме сталося.', error: true } });
	expect(submitOutcome(true, { type: 'failure' }).notice.text).toBe('Не вдалося зберегти.');
	expect(submitOutcome(true, { type: 'error' }))
		.toEqual({ reset: false, fresh: null, notice: { text: "Не вдалося зберегти. Перевірте з'єднання і натисніть ще раз.", error: true } });
});
