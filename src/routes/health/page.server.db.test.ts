import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { addUser, resetDb } from '../../../test/db';
import { event } from '../../../test/event';
import type { SessionUser } from '../../lib/server/auth/session';
import { db } from '../../lib/server/db';
import { healthDoses } from '../../lib/server/db/schema';
import { getSeries, listSeries } from '../../lib/server/health/repo';
import { seriesDates } from '../../lib/health/recurrence';
import { givenText } from '../../lib/health/reminders';
import { sendSlack } from '../../lib/server/slack';
import type { Agenda } from '../../lib/health/status';
import { k } from '../../lib/walks/testkit';
import { actions, load } from './+page.server';

vi.mock('../../lib/server/slack', () => ({ sendSlack: vi.fn() }));
vi.mock('../../lib/server/health/repo', async (original) => {
	const repo = await original<typeof import('../../lib/server/health/repo')>();
	return { ...repo, getSeries: vi.fn(repo.getSeries) };
});

vi.mock('../../lib/health/reminders', async (original) => {
	const reminders = await original<typeof import('../../lib/health/reminders')>();
	return { ...reminders, givenText: vi.fn(reminders.givenText) };
});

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
/** Ключ події та її дата й час, як їх показує шторка. */
const keyAt = (keyDate: string) => ({ seriesId: '1', keyDate, keyIdx: '0', seenDate: keyDate, seenTime: '' });
const KEY = keyAt('2026-12-26');
const GIVE = { ...KEY, givenDate: '2026-12-30', note: '' };
const CHANGED = { status: 409, data: { message: 'Графік змінився. Перевірте список.' } };
const INVALID = { status: 400, data: { message: 'Невірні дані події.' } };
const BAD_DATE = { status: 400, data: { message: 'Невірна дата.' } };
const create = (f: object = F) => actions.healthCreate(event(user, { series: JSON.stringify(f) }));
const give = (p: Record<string, string> = {}, who = user) => actions.healthGive(event(who, { ...GIVE, ...(p.keyDate ? keyAt(p.keyDate) : {}), ...p }));
const doses = async () => (await listSeries())[0].doses;
/** Форма події так, як її бачить відкрита шторка. */
const opened = async (key = '1/2026-12-26/0') => JSON.stringify(((await load(event(user, {}, '?month=2026-12'))) as Data).events[key].form);
const save = async (p: Record<string, string> = {}, f: object = F) =>
	actions.healthEdit(event(user, { ...KEY, scope: 'all', opened: await opened(), series: JSON.stringify(f), ...p }));
/** Подія запиту з довільною формою: з файлами й без полів. */
const raw = (fields: Record<string, string | Blob>) => {
	const form = new FormData();
	for (const [name, v] of Object.entries(fields)) form.set(name, v);
	return { locals: { user }, request: new Request('http://localhost/', { method: 'POST', body: form }) } as never;
};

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
		otherTimes: []
	});
	expect(d.events['1/2027-01-26/0']).toMatchObject({ status: 'plan', ruleStart: '2026-12-26', form: { start: '2027-01-26' } });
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
	const before = await listSeries(), stale = keyAt('2026-12-27');
	expect(await actions.healthGive(event(user, { ...stale, givenDate: '2026-12-30', note: '' }))).toMatchObject(CHANGED);
	expect(await actions.healthUngive(event(user, stale))).toMatchObject(CHANGED);
	expect(await actions.healthShift(event(user, stale))).toMatchObject(CHANGED);
	expect(await actions.healthBook(event(user, { ...stale, date: '2027-01-02', time: '' }))).toMatchObject(CHANGED);
	expect(await actions.healthEdit(event(user, { ...stale, scope: 'all', opened: await opened(), series: JSON.stringify(F) }))).toMatchObject(CHANGED);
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
	expect(await actions.healthBook(event(user, { ...KEY, seenDate: '2027-01-05', seenTime: '14:30', date: '2026-12-30', time: '' }))).toMatchObject({ ok: true });
	expect((await listSeries())[0].overrides).toMatchObject([{ date: '2026-12-30', time: null }]);
});

test('booking is refused for a pill and bad fields', async () => {
	const book = (p: Record<string, string> = {}) => actions.healthBook(event(user, { ...KEY, date: '2027-01-05', time: '', ...p }));
	await create();
	expect(await book()).toMatchObject(INVALID);
	await create({ ...F, kind: 'vaccine' });
	expect(await book({ seriesId: '2', date: '2026-12-29' })).toMatchObject(BAD_DATE);
	expect(await book({ seriesId: '2', date: 'x' })).toMatchObject(BAD_DATE);
	expect(await book({ seriesId: '2', time: '25:00' })).toMatchObject(INVALID);
	await give();
	expect(await book()).toMatchObject(INVALID);
	expect((await listSeries()).flatMap((s) => s.overrides)).toEqual([]);
});

test('booking a vaccine given meanwhile is 409', async () => {
	await create({ ...F, kind: 'vaccine' });
	await give({}, other);
	expect(await actions.healthBook(event(user, { ...KEY, date: '2027-01-05', time: '' }))).toMatchObject(CHANGED);
	expect((await listSeries())[0].overrides).toEqual([]);
});

test('an orphan can be un-given but not edited or deleted', async () => {
	await create();
	await db.insert(healthDoses).values({ itemId: 1, keyDate: '2026-12-20', keyIdx: 0, givenDate: '2026-12-20', userId: user.id, note: '', createdAt: new Date() });
	const orphan = keyAt('2026-12-20');
	const before = await listSeries();
	expect(await actions.healthEdit(event(user, { ...orphan, scope: 'all', opened: await opened(), series: JSON.stringify(F) }))).toMatchObject(INVALID);
	expect(await actions.healthDelete(event(user, { ...orphan, scope: 'all' }))).toMatchObject(INVALID);
	expect(await listSeries()).toEqual(before);
	expect(await actions.healthUngive(event(user, orphan))).toMatchObject({ ok: true });
	expect(await doses()).toEqual([]);
});

test('garbage series and scope are 400', async () => {
	expect(await create({ ...F, title: '' })).toMatchObject({ status: 400, data: { message: 'Впишіть назву.' } });
	expect(await actions.healthCreate(event(user, { series: '{' }))).toMatchObject(INVALID);
	await create();
	const edit = (p: Record<string, string>) => save(p);
	expect(await actions.healthDelete(event(user, { ...KEY, scope: 'some' }))).toMatchObject(INVALID);
	expect(await edit({ scope: 'some' })).toMatchObject(INVALID);
	expect(await edit({ scope: 'this', series: JSON.stringify({ ...F, rec: null }) })).toMatchObject(INVALID);
	expect(await edit({ series: JSON.stringify({ ...F, title: '' }) })).toMatchObject({ status: 400, data: { message: 'Впишіть назву.' } });
	expect(await listSeries()).toMatchObject([{ title: 'Від кліщів', rec: F.rec }]);
});

test('edit and delete by scope', async () => {
	await create();
	const edit = await save({ scope: 'this' }, { ...F, title: 'Краплі' });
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

test('a save from a stale form is refused', async () => {
	await create({ ...F, times: ['08:00'] });
	const before = await opened();
	await save({}, { ...F, times: ['21:00'] });
	const stored = await listSeries();
	expect(await save({ opened: before }, { ...F, title: 'Краплі', times: ['08:00'] })).toMatchObject(CHANGED);
	expect(await listSeries()).toEqual(stored);
});

test('field order in the opened form does not matter', async () => {
	await create();
	const reverse = (v: unknown): unknown =>
		Array.isArray(v) ? v : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([name, x]) => [name, reverse(x)])) : v;
	const shuffled = JSON.stringify(reverse(JSON.parse(await opened())));
	expect(await save({ opened: shuffled }, { ...F, title: 'Краплі' })).toMatchObject({ ok: true });
});

test.each(['', '{', 'null', '[]', '1'])('a malformed opened form %o is 400', async (v) => {
	await create();
	expect(await save({ opened: v })).toMatchObject(INVALID);
});

test('a deeply nested opened form is 400', async () => {
	await create();
	const deep = `{"a":${'['.repeat(50_000)}${']'.repeat(50_000)}}`;
	expect(await save({ opened: deep })).toMatchObject(INVALID);
});

// ——— Те, що людина бачила ———

const DAILY_AT = (...times: string[]) => ({ ...F, start: '2026-12-29', times, rec: { ...F.rec, freq: 'day' } });
const SEEN = { ...keyAt('2026-12-30'), seenTime: '08:00' };

test('hours changed by the other person: the old key does not reach another hour', async () => {
	await create({ ...DAILY_AT('08:00'), kind: 'vaccine' });
	const before = await opened('1/2026-12-30/0');
	const f = { ...DAILY_AT('06:00', '08:00'), kind: 'vaccine', start: '2026-12-30' };
	expect(await actions.healthEdit(event(other, { ...SEEN, scope: 'all', opened: before, series: JSON.stringify(f) }))).toMatchObject({ ok: true });
	const stored = await listSeries();
	const fields = { ...SEEN, givenDate: '2026-12-30', date: '2027-01-05', time: '10:00', scope: 'this', series: JSON.stringify(f) };
	const fresh = await opened('1/2026-12-30/0');
	for (const name of ['healthGive', 'healthBook', 'healthDelete', 'healthUngive', 'healthShift', 'healthEdit'] as const) {
		expect(await actions[name](event(user, { ...fields, opened: fresh })), name).toMatchObject(CHANGED);
	}
	expect(await listSeries()).toEqual(stored);
	// Дотик на оновленому списку записує саме 08:00.
	expect(await actions.healthGive(event(user, { ...fields, keyIdx: '1' }))).toMatchObject({ ok: true });
	expect(await actions.healthUngive(event(user, SEEN))).toMatchObject(CHANGED);
	expect(await doses()).toMatchObject([{ keyDate: '2026-12-30', keyIdx: 1 }]);
});

test('an event moved meanwhile is refused; one given meanwhile still names the person', async () => {
	await create({ ...F, kind: 'vaccine' });
	await actions.healthBook(event(other, { ...KEY, date: '2027-01-05', time: '14:30' }));
	expect(await give()).toMatchObject(CHANGED);
	expect(await give({ seenDate: '2027-01-05', seenTime: '14:30' }, other)).toMatchObject({ ok: true });
	expect(await give({ seenDate: '2027-01-05', seenTime: '14:30' })).toMatchObject({ status: 409, data: { message: 'Вже дано: Олена, 09:00' } });
});

test.each<Record<string, string>>([{ seenDate: '' }, { seenDate: '2026-02-30' }, { seenTime: '8:00' }, { seenTime: 'x' }])('a malformed seen value %o is 400', async (p) => {
	await create();
	const fields = { ...GIVE, date: '2027-01-05', time: '', scope: 'this', opened: await opened(), series: JSON.stringify(F), ...(p as object) };
	for (const name of ['healthGive', 'healthBook', 'healthDelete', 'healthUngive', 'healthShift', 'healthEdit'] as const) {
		expect(await actions[name](event(user, fields)), name).toMatchObject(INVALID);
	}
	const { seenDate: _, ...noDate } = GIVE;
	const { seenTime: __, ...noTime } = GIVE;
	for (const x of [noDate, noTime]) expect(await actions.healthGive(event(user, x))).toMatchObject(INVALID);
	expect(await doses()).toEqual([]);
});

test('a give is saved even if the text or the offer cannot be built', async () => {
	await create();
	vi.mocked(givenText).mockImplementationOnce(() => {
		throw new Error('boom');
	});
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	try {
		expect(await give()).toMatchObject({ ok: true, undoId: expect.any(String), shift: null });
		expect(await doses()).toHaveLength(1);
		expect(log).toHaveBeenCalledTimes(1);
	} finally {
		log.mockRestore();
	}
});

test('the new half warns about the last dose of the old one', async () => {
	await create();
	await give();
	await actions.healthShift(event(user, KEY));
	const d = (await load(event(user, {}, '?month=2027-01'))) as Data;
	expect(d.events['2/2027-01-30/0']).toMatchObject({ status: 'plan', last: { givenDate: '2026-12-30', userName: 'Юрій' } });
});

test('a null character is refused', async () => {
	expect(await create({ ...F, title: 'а\0б' })).toMatchObject(INVALID);
	expect(await create({ ...F, note: '\0' })).toMatchObject(INVALID);
	await create();
	expect(await give({ note: 'а\0' })).toMatchObject(INVALID);
	expect(await doses()).toEqual([]);
});

test('a file or a missing field is 400', async () => {
	await create({ ...F, kind: 'vaccine' });
	const file = new File(['x'], 'x.txt');
	const book = { ...KEY, date: '2027-01-05' };
	expect(await actions.healthGive(raw({ ...GIVE, note: file }))).toMatchObject(INVALID);
	expect(await actions.healthGive(raw({ ...KEY, givenDate: file }))).toMatchObject(BAD_DATE);
	expect(await actions.healthGive(raw({ ...KEY, note: '' }))).toMatchObject(BAD_DATE);
	expect(await actions.healthBook(raw(book))).toMatchObject(INVALID);
	expect(await actions.healthBook(raw({ ...book, time: file }))).toMatchObject(INVALID);
	expect(await actions.healthCreate(raw({}))).toMatchObject(INVALID);
	expect(await actions.healthCreate(raw({ series: file }))).toMatchObject(INVALID);
	expect(await actions.healthEdit(raw({ ...KEY, scope: 'all', series: JSON.stringify(F) }))).toMatchObject(INVALID);
	expect(await actions.healthEdit(raw({ ...KEY, scope: 'all', opened: await opened() }))).toMatchObject(INVALID);
	expect(await actions.healthUndo(raw({}))).toMatchObject(INVALID);
	expect(await actions.healthUndo(raw({ undoId: file }))).toMatchObject(INVALID);
	expect(await listSeries()).toMatchObject([{ doses: [], overrides: [] }]);
	// Без примітки запис проходить.
	expect(await actions.healthGive(raw({ ...KEY, givenDate: '2026-12-30' }))).toMatchObject({ ok: true });
});

test('after a give nothing is read again', async () => {
	await create();
	vi.mocked(getSeries).mockClear().mockRejectedValue(new Error('boom'));
	expect(await give()).toMatchObject({ ok: true, shift: { shifted: '2027-01-30' } });
	await vi.waitFor(() => expect(sendSlack).toHaveBeenCalledExactlyOnceWith('💊 Від кліщів: дано, Юрій. Наступна 26 січня 2027.'));
	expect(getSeries).not.toHaveBeenCalled();
});

test('the arrows stop at the limits of the dates', async () => {
	expect(await load(event(user, {}, '?month=2000-01'))).toMatchObject({ prev: null, next: '2000-02' });
	expect(await load(event(user, {}, '?month=2100-12'))).toMatchObject({ prev: '2100-11', next: null });
});

const HOURS = ['08:00', '12:00', '16:00', '20:00'];
const DAILY = { freq: 'day' as const, n: 1, weekdays: [], mode: 'date' as const, end: { type: 'never' as const } };
/** Межа з великим запасом: у нормі це десятки мілісекунд. */
const loadsQuickly = async (query: string) => {
	const started = performance.now();
	await load(event(user, {}, query));
	expect(performance.now() - started).toBeLessThan(2000);
};

test('a year of records four times a day loads quickly', async () => {
	await create({ ...F, start: '2025-12-30', times: HOURS, rec: DAILY });
	const rows = seriesDates({ start: '2025-12-30', rec: DAILY }, '2026-12-29').flatMap((d) =>
		[0, 1, 2, 3].map((keyIdx) => ({ itemId: 1, keyDate: d, keyIdx, givenDate: d, userId: user.id, note: '', createdAt: new Date() }))
	);
	await db.insert(healthDoses).values(rows);
	await loadsQuickly('');
}, 120_000);

test('the last month of the calendar loads quickly', async () => {
	await create({ ...F, start: '2026-12-30', times: HOURS, rec: DAILY });
	await loadsQuickly('?month=2100-12');
}, 120_000);
