import { afterEach, expect, test, vi } from 'vitest';
import { sendSlack } from './slack';

afterEach(() => vi.restoreAllMocks());

test('posts JSON once on success', async () => {
	const f = vi.fn().mockResolvedValue(new Response('ok'));
	expect(await sendSlack('hi', { url: 'https://h/x', fetchFn: f })).toBe(true);
	expect(f).toHaveBeenCalledTimes(1);
	expect(f.mock.calls[0][0]).toBe('https://h/x');
	expect(f.mock.calls[0][1].method).toBe('POST');
	expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ text: 'hi' });
});

test('retries once after a 500, then succeeds', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const f = vi.fn().mockResolvedValueOnce(new Response('', { status: 500 })).mockResolvedValue(new Response('ok'));
	expect(await sendSlack('hi', { url: 'https://h/x', fetchFn: f })).toBe(true);
	expect(f).toHaveBeenCalledTimes(2);
});

test('two failures: false, no throw, webhook url not logged', async () => {
	const err = vi.spyOn(console, 'error').mockImplementation(() => {});
	const f = vi.fn().mockRejectedValue(new Error('network down at https://h/secret-path'));
	expect(await sendSlack('hi', { url: 'https://h/secret-path', fetchFn: f })).toBe(false);
	expect(f).toHaveBeenCalledTimes(2);
	expect(err).toHaveBeenCalled();
	expect(JSON.stringify(err.mock.calls)).not.toContain('secret-path');
});

test('hanging request is aborted by the timeout', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const f = vi.fn((_url: unknown, init: RequestInit) =>
		new Promise<Response>((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))));
	expect(await sendSlack('hi', { url: 'https://h/x', fetchFn: f as unknown as typeof fetch, timeoutMs: 20 })).toBe(false);
	expect(f).toHaveBeenCalledTimes(2);
});

test('escapes Slack control characters once, keeps emoji and Ukrainian', async () => {
	const f = vi.fn().mockResolvedValue(new Response('ok'));
	await sendSlack('💊 Від кліщів <!channel> & &amp; «ї» > 1', { url: 'https://h/x', fetchFn: f });
	expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ text: '💊 Від кліщів &lt;!channel&gt; &amp; &amp;amp; «ї» &gt; 1' });
});
