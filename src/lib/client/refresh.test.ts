import { expect, test, vi } from 'vitest';
import { refreshWhenReachable } from './refresh';

const deps = (response: Partial<Response> | Error) => ({
	fetchFn: vi.fn(async () => { if (response instanceof Error) throw response; return response as Response; }),
	invalidate: vi.fn(async () => {}),
	goToLogin: vi.fn()
});

test('server answers: data is refreshed', async () => {
	const d = deps({ ok: true, type: 'basic' });
	expect(await refreshWhenReachable(d)).toBe('refreshed');
	expect(d.fetchFn).toHaveBeenCalledWith('/ping', { redirect: 'manual', cache: 'no-store' });
	expect(d.invalidate).toHaveBeenCalledTimes(1);
});

test('network is down: nothing is refreshed and nothing throws', async () => {
	const d = deps(new TypeError('Failed to fetch'));
	expect(await refreshWhenReachable(d)).toBe('offline');
	expect(d.invalidate).not.toHaveBeenCalled();
});

test('server answers with an error (restart, 502): nothing is refreshed', async () => {
	const d = deps({ ok: false, status: 502, type: 'basic' });
	expect(await refreshWhenReachable(d)).toBe('offline');
	expect(d.invalidate).not.toHaveBeenCalled();
});

test('session is gone (redirect to /login): go to the login page', async () => {
	const d = deps({ ok: false, status: 0, type: 'opaqueredirect' });
	expect(await refreshWhenReachable(d)).toBe('signed-out');
	expect(d.goToLogin).toHaveBeenCalledTimes(1);
	expect(d.invalidate).not.toHaveBeenCalled();
});

test('a refresh that fails after a good probe does not throw', async () => {
	const d = deps({ ok: true, type: 'basic' });
	d.invalidate.mockRejectedValue(new Error('boom'));
	expect(await refreshWhenReachable(d)).toBe('offline');
});
