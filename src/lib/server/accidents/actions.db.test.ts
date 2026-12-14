import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { fd } from '../../../../test/event';
import { k } from '../../walks/testkit';
import { deleteAccidentAction, editAccidentAction } from './actions';
import { accidentsBetween, createAccident } from './repo';

const now = new Date('2026-12-14T14:30:00Z');
let id: string;
beforeEach(async () => {
	await resetDb();
	const userId = await addUser('olena@example.com', 'Олена');
	const { accident } = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	id = String(accident.id);
});

test('editAccidentAction updates time (as Kyiv time), place and counts', async () => {
	expect(await editAccidentAction(fd({ id, happenedAt: '2026-12-14T10:00', place: 'bed', pee: '0', poo: '2' }), now)).toEqual({ ok: true });
	expect(await accidentsBetween(new Date(0), new Date('2100-01-01'))).toMatchObject([{ happenedAt: k('2026-12-14T10:00'), place: 'bed', peeCount: 0, pooCount: 2 }]);
});
test('editAccidentAction answers 400 for zeros, bad place, bad and future time; 404 for a missing record', async () => {
	const base = { id, happenedAt: '2026-12-14T10:00', place: 'bed', pee: '1', poo: '0' };
	for (const bad of [{ pee: '0' }, { place: 'roof' }, { happenedAt: '' }, { happenedAt: '2026-12-15T10:00' }, { pee: '99' }])
		expect(await editAccidentAction(fd({ ...base, ...bad }), now)).toMatchObject({ status: 400 });
	expect(await editAccidentAction(fd({ ...base, id: '999' }), now)).toMatchObject({ status: 404, data: { message: 'Цього запису вже немає.' } });
	expect(await editAccidentAction(fd({ ...base, id: 'x' }), now)).toMatchObject({ status: 404 });
});
test('deleteAccidentAction deletes once', async () => {
	expect(await deleteAccidentAction(fd({ id }))).toEqual({ ok: true });
	expect(await deleteAccidentAction(fd({ id }))).toMatchObject({ status: 404 });
});
