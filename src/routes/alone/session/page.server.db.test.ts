import { beforeEach, expect, test, vi } from 'vitest';
import { addUser, resetDb } from '../../../../test/db';
import { event } from '../../../../test/event';
import type { SessionUser } from '../../../lib/server/auth/session';
import { sendSlack } from '../../../lib/server/slack';
import { listSessions, setStage } from '../../../lib/server/training/repo';
import { actions, load } from './+page.server';

vi.mock('../../../lib/server/slack', () => ({ sendSlack: vi.fn() }));

const UUID = '11111111-1111-4111-8111-111111111111';
let user: SessionUser;
beforeEach(async () => {
	await resetDb();
	const id = await addUser('yuriy@example.com', 'Юрчик');
	await addUser('svitlana@example.com', 'Світланка');
	user = { id, email: 'yuriy@example.com', displayName: 'Юрчик', pictureUrl: null };
	vi.mocked(sendSlack).mockReset().mockResolvedValue(true);
});

const good = () => ({ clientId: UUID, stage: '3', startedAt: String(Date.now() - 600_000), exits: '[{"s":35,"r":"calm"},{"s":70,"r":"fail"},{"s":35,"r":"calm"}]' });

test('save stores the session, answers with a summary and notifies Slack once', async () => {
	await setStage(3, new Date(Date.now() - 86_400_000));
	const r = await actions.save(event(user, good()));
	expect(r).toMatchObject({ ok: true, probe: false, summary: { target: 120, streak: 0, effect: 'Лічильник «3 поспіль» почнеться заново.', partner: 'Світланка', session: { longest: 35, fails: 1, state: 'З', day: 'сьогодні', by: 'Юрчик' } } });
	await vi.waitFor(() => expect(vi.mocked(sendSlack)).toHaveBeenCalledTimes(1));
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toMatch(/^🏠 Сам удома · Юрчик · етап 3 · найдовший вихід 35 с · виходів 3, зривів 1 · /);
	expect(await actions.save(event(user, good()))).toMatchObject({ ok: true, summary: { session: { longest: 35 } } });
	expect(await listSessions()).toHaveLength(1);
	expect(vi.mocked(sendSlack)).toHaveBeenCalledTimes(1);
});

test('a session of another stage has streak 0', async () => {
	await setStage(4, new Date(Date.now() - 86_400_000));
	const calm = '[{"s":130,"r":"calm"}]';
	expect(await actions.save(event(user, { ...good(), exits: calm }))).toMatchObject({ ok: true, summary: { streak: 0, session: { stage: 3 } } });
});

test('save does not wait for Slack', async () => {
	vi.mocked(sendSlack).mockReturnValue(new Promise(() => {}));
	expect(await actions.save(event(user, good()))).toMatchObject({ ok: true });
});

test('a probe session', async () => {
	expect(await actions.save(event(user, { ...good(), stage: '0', exits: '[{"s":28,"r":"fail"}]' }))).toEqual({ ok: true, probe: true });
	await vi.waitFor(() => expect(vi.mocked(sendSlack).mock.calls[0][0]).toBe('🏠 Сам удома · Юрчик · пробний вихід: 28 с до першого гавкоту.'));
});

test('a start time from a wrong clock is replaced by now', async () => {
	await actions.save(event(user, { ...good(), startedAt: String(Date.now() + 9e9) }));
	expect(Math.abs((await listSessions())[0].startedAt.getTime() - Date.now())).toBeLessThan(5000);
});

test.each([
	{ clientId: 'nope' }, { stage: '8' }, { stage: '' }, { startedAt: 'yesterday' }, { exits: '[]' }, { exits: 'x' }, { exits: '[{"s":0,"r":"calm"}]' },
	{ exits: '[{"s":43201,"r":"calm"}]' }, { exits: '[{"s":5,"r":"ok"}]' }, { stage: '0' }, { stage: '0', exits: '[{"s":28,"r":"calm"}]' }
])('save rejects %o', async (over) => {
	expect(await actions.save(event(user, { ...good(), ...over }))).toMatchObject({ status: 400, data: { message: 'Невірні дані сесії.' } });
	expect(await listSessions()).toEqual([]);
	expect(vi.mocked(sendSlack)).not.toHaveBeenCalled();
});

test('load gives the snapshot for the live session', async () => {
	expect(await load(event(user))).toMatchObject({ stage: 0, target: null, base: 10, probe: true, partner: 'Світланка' });
});

test('load on stage 1 redirects to /alone', async () => {
	await setStage(1, new Date(Date.now() - 86_400_000));
	await expect(load(event(user))).rejects.toMatchObject({ status: 303, location: '/alone' });
});
