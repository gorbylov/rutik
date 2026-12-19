import { eq } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { db } from '../db';
import { users } from '../db/schema';
import { people, scheduleCells, scheduleOwner, setScheduleCell } from './repo';

let yuriy: number;
let svitlana: number;
beforeEach(async () => {
	await resetDb();
	yuriy = await addUser('yurii@example.com', 'Юра');
	svitlana = await addUser('svitlana@example.com', 'Світлана');
});

test('empty schedule: no cells, people listed by id', async () => {
	expect(await scheduleCells()).toEqual([]);
	expect(await people()).toEqual([{ id: yuriy, name: 'Юра' }, { id: svitlana, name: 'Світлана' }]);
	expect(await scheduleOwner(0, 0)).toBeNull();
});
test('setScheduleCell creates, then replaces the same cell', async () => {
	expect(await setScheduleCell({ weekday: 1, slot: 0, userId: yuriy })).toBe(true);
	expect(await setScheduleCell({ weekday: 1, slot: 0, userId: svitlana })).toBe(true);
	expect(await scheduleCells()).toEqual([{ weekday: 1, slot: 0, userId: svitlana }]);
	expect(await scheduleOwner(1, 0)).toEqual({ id: svitlana, name: 'Світлана' });
});
test('unknown person changes nothing', async () => {
	await setScheduleCell({ weekday: 1, slot: 0, userId: yuriy });
	expect(await setScheduleCell({ weekday: 1, slot: 0, userId: 9999 })).toBe(false);
	expect(await scheduleCells()).toEqual([{ weekday: 1, slot: 0, userId: yuriy }]);
});
test('ten simultaneous taps on one cell leave one row', async () => {
	await Promise.all(Array.from({ length: 10 }, (_, i) => setScheduleCell({ weekday: 6, slot: 2, userId: i % 2 ? yuriy : svitlana })));
	const cells = await scheduleCells();
	expect(cells).toHaveLength(1);
	expect([yuriy, svitlana]).toContain(cells[0].userId);
});
test('deleting a person frees their cells', async () => {
	await setScheduleCell({ weekday: 0, slot: 0, userId: yuriy });
	await setScheduleCell({ weekday: 0, slot: 1, userId: svitlana });
	await db.delete(users).where(eq(users.id, yuriy));
	expect(await scheduleCells()).toEqual([{ weekday: 0, slot: 1, userId: svitlana }]);
});
