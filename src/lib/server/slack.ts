import { config } from './config';

type Options = { url?: string; fetchFn?: typeof fetch; timeoutMs?: number };

/**
 * Надсилає текст у Slack Incoming Webhook. Одна повторна спроба; ніколи не кидає.
 * Адреса webhook є секретом, тому в журнал потрапляє лише причина без адреси.
 */
export async function sendSlack(text: string, opts: Options = {}): Promise<boolean> {
	const url = opts.url ?? config.slackWebhookUrl;
	const fetchFn = opts.fetchFn ?? fetch;
	const timeoutMs = opts.timeoutMs ?? 5000;
	let reason = '';
	for (let attempt = 1; attempt <= 2; attempt++) {
		try {
			const response = await fetchFn(url, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ text }),
				signal: AbortSignal.timeout(timeoutMs)
			});
			if (response.ok) return true;
			reason = `HTTP ${response.status}`;
		} catch (e) {
			reason = e instanceof Error ? e.name : 'невідома помилка';
		}
	}
	console.error(`Slack: повідомлення не надіслано після двох спроб (${reason})`);
	return false;
}
