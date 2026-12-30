import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { addUser, resetDb } from '../../../test/db';
import { event } from '../../../test/event';
import type { SessionUser } from '../../lib/server/auth/session';
import { db } from '../../lib/server/db';
import { healthDoses } from '../../lib/server/db/schema';
import { listSeries } from '../../lib/server/health/repo';
import { sendSlack } from '../../lib/server/slack';
import type { Agenda } from '../../lib/health/status';
import { k } from '../../lib/walks/testkit';
import { actions, load } from './+page.server';

vi.mock('../../lib/server/slack', () => ({ sendSlack: vi.fn() }));

type Data = Exclude<Awaited<ReturnType<typeof load>>, void>;

let user: SessionUser;
let other: SessionUser;
const person = async (email: string, displayName: string): Promise<SessionUser> => ({
	id: await addUser(email, displayName), email, displayName, pictureUrl: null
});
beforeEach(async () => {
	await resetDb();
	user = await person('yuriy@example.com', 'Юрій');
	other = await person('olena@example.com', 'Олена');
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(k('2026-12-30T09:00'));
	vi.mocked(sendSlack).mockReset().mockResolvedValue(true);
});
afterEach(() => {
	vi.useRealTimers();
});

const F = { kind: 'pill', title: 'Від кліщів', note: '', start: '2026-12-26', times: [], rec: { freq: 'month', n: 1, weekdays: [], mode: 'date', end: { type: 'never' } }, notify: [0] };
const KEY = { seriesId: '1', keyDate: '2026-12-26', keyIdx: '0' };
const GIVE = { ...KEY, givenDate: '2026-12-30', note: '' };
const CHANGED = { status: 409, data: { message: 'Графік змінився. Перевірте список.' } };
const INVALID = { status: 400, data: { message: 'Невірні дані події.' } };
const BAD_DATE = { status: 400, data: { message: 'Невірна дата.' } };
const create = (f: object = F) => actions.healthCreate(event(user, { series: JSON.stringify(f) }));
const give = (p: Record<string, string> = {}, who = user) => actions.healthGive(event(who, { ...GIVE, ...p }));
const doses = async () => (await listSeries())[0].doses;

test('an empty page', async () => {
	expect(await load(event(user))).toMatchObject({ today: '2026-12-30', month: null, title: 'Грудень 2026', prev: '2026-11', next: '2027-01', agenda: { pinned: [], days: [] }, events: {} });
});

test('a chosen month sets the title and the arrows', async () => {
	expect(await load(event(user, {}, '?month=2027-01'))).toMatchObject({ month: '2027-01', title: 'Січень 2027', prev: '2026-12', next: '2027-02' });
});

test('every row has its event view; a bad month is ignored', async () => {
	await create();
	for (const q of ['', '?month=2026-12', '?month=2026-13', '?month=x']) {
		const d = (await load(event(user, {}, q))) as Data;
		expect(d.month).toBe(q === '?month=2026-12' ? '2026-12' : null);
		const rows = [...d.agenda.pinned, ...d.agenda.days.flatMap((x: Agenda['days'][number]) => x.rows)];
		expect(rows.length).toBeGreaterThan(0);
		for (const r of rows) expect(d.events[`${r.o.seriesId}/${r.o.keyDate}/${r.o.keyIdx}`]).toBeDefined();
	}
});

test('an event view carries what the sheet and the form need', async () => {
	await create({ ...F, times: ['20:00'] });
	const d = (await load(event(user, {}, '?month=2026-12'))) as Data;
	expect(d.events['1/2026-12-26/0']).toMatchObject({
		key: { seriesId: 1, keyDate: '2026-12-26', keyIdx: 0 },
		occurrence: { date: '2026-12-26', time: '20:00' },
		repeats: true,
		rule: 'щомісяця 26 числа',
		form: { start: '2026-12-26', times: ['20:00'] },
		last: null,
		ownTime: '20:00',
		firstDay: true
	});
	expect(d.events['1/2027-01-26/0']).toMatchObject({ status: 'plan', firstDay: false, form: { start: '2027-01-26' } });
});

test('give: saved, one Slack message, shift offered, shift applied', async () => {
	await create();
	const r = await give();
	expect(r).toMatchObject({ ok: true, shift: { planned: '2027-01-26', shifted: '2027-01-30' } });
	expect(await doses()).toMatchObject([{ keyDate: '2026-12-26', givenDate: '2026-12-30', userId: user.id }]);
	await vi.waitFor(() => expect(sendSlack).toHaveBeenCalledExactlyOnceWith('💊 Від кліщів: дано, Юрій. Наступна 26 січня 2027.'));
	expect(await actions.healthShift(event(user, KEY))).toMatchObject({ ok: true });
	expect((await listSeries()).map((s) => s.start)).toEqual(['2026-12-26', '2027-01-30']);
});

test('shift counts from the day stored in the database', async () => {
	await create();
	await give({ givenDate: '2026-12-29' });
	expect(await actions.healthShift(event(user, { ...KEY, givenDate: '2026-12-30' }))).toMatchObject({ ok: true });
	expect((await listSeries()).map((s) => s.start)).toEqual(['2026-12-26', '2027-01-29']);
});

test('shift without a record or without anything to move is 409', async () => {
	await create();
	expect(await actions.healthShift(event(user, KEY))).toMatchObject(CHANGED);
	await give({ givenDate: '2026-12-26' });
	expect(await actions.healthShift(event(user, KEY))).toMatchObject(CHANGED);
	expect(await listSeries()).toHaveLength(1);
});

test('the second person is told who gave it and Slack stays quiet', async () => {
	await create();
	await give();
	expect(await give({}, other)).toMatchObject({ status: 409, data: { message: 'Вже дано: Юрій, 09:00' } });
	await vi.waitFor(() => expect(sendSlack).toHaveBeenCalled());
	expect(sendSlack).toHaveBeenCalledTimes(1);
});

test('a future event can be given ahead', async () => {
	await create();
	expect(await give({ keyDate: '2027-01-26' })).toMatchObject({ ok: true });
});

test('a failed or hanging Slack does not fail the action', async () => {
	await create();
	vi.mocked(sendSlack).mockRejectedValue(new Error('boom'));
	expect(await give()).toMatchObject({ ok: true });
	vi.mocked(sendSlack).mockReturnValue(new Promise(() => {}));
	expect(await give({ keyDate: '2027-01-26' })).toMatchObject({ ok: true });
});

test('a stale key changes nothing', async () => {
	await create();
	const before = await listSeries(), stale = { ...KEY, keyDate: '2026-12-27' };
	expect(await actions.healthGive(event(user, { ...stale, givenDate: '2026-12-30', note: '' }))).toMatchObject(CHANGED);
	expect(await actions.healthUngive(event(user, stale))).toMatchObject(CHANGED);
	expect(await actions.healthShift(event(user, stale))).toMatchObject(CHANGED);
	expect(await actions.healthBook(event(user, { ...stale, date: '2027-01-02', time: '' }))).toMatchObject(CHANGED);
	expect(await actions.healthEdit(event(user, { ...stale, scope: 'all', series: JSON.stringify(F) }))).toMatchObject(CHANGED);
	expect(await actions.healthDelete(event(user, { ...stale, scope: 'all' }))).toMatchObject(CHANGED);
	expect(await actions.healthUndo(event(user, { undoId: 'nope' }))).toMatchObject(CHANGED);
	expect(await listSeries()).toEqual(before);
});

test.each([{ seriesId: 'x' }, { seriesId: '0' }, { seriesId: '99999999999' }, { keyDate: '2026-02-30' }, { keyIdx: '4' }, { note: 'х'.repeat(301) }])('give rejects %o', async (p) => {
	await create();
	expect(await give(p as unknown as Record<string, string>)).toMatchObject(INVALID);
	expect(await doses()).toEqual([]);
});

test.each([{ givenDate: '2026-12-31' }, { givenDate: '' }])('give rejects the day %o', async (p) => {
	await create();
	expect(await give(p)).toMatchObject(BAD_DATE);
	expect(await doses()).toEqual([]);
});

test('ungive removes the record; without one it is 409', async () => {
	await create();
	expect(await actions.healthUngive(event(user, KEY))).toMatchObject(CHANGED);
	await give();
	expect(await actions.healthUngive(event(user, KEY))).toMatchObject({ ok: true, undoId: expect.any(String) });
	expect(await doses()).toEqual([]);
});

test('booking a visit moves a not-given vaccine', async () => {
	await create({ ...F, kind: 'vaccine' });
	expect(await actions.healthBook(event(user, { ...KEY, date: '2027-01-05', time: '14:30' }))).toMatchObject({ ok: true, undoId: expect.any(String) });
	expect((await listSeries())[0].overrides).toMatchObject([{ keyDate: '2026-12-26', date: '2027-01-05', time: '14:30', booked: true }]);
	expect(await actions.healthBook(event(user, { ...KEY, date: '2026-12-30', time: '' }))).toMatchObject({ ok: true });
	expect((await listSeries())[0].overrides).toMatchObject([{ date: '2026-12-30', time: null }]);
});

test('booking is refused for a pill, a given vaccine and bad fields', async () => {
	const book = (p: Record<string, string> = {}) => actions.healthBook(event(user, { ...KEY, date: '2027-01-05', time: '', ...p }));
	await create();
	expect(await book()).toMatchObject(INVALID);
	await create({ ...F, kind: 'vaccine' });
	expect(await book({ seriesId: '2', date: '2026-12-29' })).toMatchObject(BAD_DATE);
	expect(await book({ seriesId: '2', date: 'x' })).toMatchObject(BAD_DATE);
	expect(await book({ seriesId: '2', time: '25:00' })).toMatchObject(INVALID);
	await give({ seriesId: '2' });
	expect(await book({ seriesId: '2' })).toMatchObject(INVALID);
	expect((await listSeries()).flatMap((s) => s.overrides)).toEqual([]);
});

test('an orphan can be un-given but not edited or deleted', async () => {
	await create();
	await db.insert(healthDoses).values({ itemId: 1, keyDate: '2026-12-20', keyIdx: 0, givenDate: '2026-12-20', userId: user.id, note: '', createdAt: new Date() });
	const orphan = { ...KEY, keyDate: '2026-12-20' };
	const before = await listSeries();
	expect(await actions.healthEdit(event(user, { ...orphan, scope: 'all', series: JSON.stringify(F) }))).toMatchObject(INVALID);
	expect(await actions.healthDelete(event(user, { ...orphan, scope: 'all' }))).toMatchObject(INVALID);
	expect(await listSeries()).toEqual(before);
	expect(await actions.healthUngive(event(user, orphan))).toMatchObject({ ok: true });
	expect(await doses()).toEqual([]);
});

test('garbage series and scope are 400', async () => {
	expect(await create({ ...F, title: '' })).toMatchObject({ status: 400, data: { message: 'Впишіть назву.' } });
	expect(await actions.healthCreate(event(user, { series: '{' }))).toMatchObject(INVALID);
	await create();
	const edit = (p: Record<string, string>) => actions.healthEdit(event(user, { ...KEY, scope: 'all', series: JSON.stringify(F), ...p }));
	expect(await actions.healthDelete(event(user, { ...KEY, scope: 'some' }))).toMatchObject(INVALID);
	expect(await edit({ scope: 'some' })).toMatchObject(INVALID);
	expect(await edit({ scope: 'this', series: JSON.stringify({ ...F, rec: null }) })).toMatchObject(INVALID);
	expect(await edit({ series: JSON.stringify({ ...F, title: '' }) })).toMatchObject({ status: 400, data: { message: 'Впишіть назву.' } });
	expect(await listSeries()).toMatchObject([{ title: 'Від кліщів', rec: F.rec }]);
});

test('edit and delete by scope', async () => {
	await create();
	const edit = await actions.healthEdit(event(user, { ...KEY, scope: 'this', series: JSON.stringify({ ...F, title: 'Краплі' }) }));
	expect(edit).toMatchObject({ ok: true, undoId: expect.any(String) });
	expect((await listSeries())[0].overrides).toMatchObject([{ keyDate: '2026-12-26', title: 'Краплі' }]);
	expect(await actions.healthDelete(event(user, { ...KEY, scope: 'this' }))).toMatchObject({ ok: true });
	expect((await listSeries())[0].overrides).toMatchObject([{ cancelled: true }]);
});

test('undo puts a deleted series back', async () => {
	await create();
	const r = (await actions.healthDelete(event(user, { ...KEY, scope: 'all' }))) as { undoId: string };
	expect(await listSeries()).toHaveLength(0);
	expect(await actions.healthUndo(event(user, { undoId: r.undoId }))).toEqual({ ok: true });
	expect(await listSeries()).toHaveLength(1);
});
