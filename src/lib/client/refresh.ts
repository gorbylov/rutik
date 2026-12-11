// Фонове оновлення даних головного екрана, яке не ламає застосунок без мережі.

type Deps = {
	fetchFn: typeof fetch;
	invalidate: () => Promise<void>;
	goToLogin: () => void;
};

/**
 * Оновлює дані лише коли сервер відповідає. Без мережі або під час перезапуску сервера нічого не робить:
 * на екрані лишаються попередні дані, наступна спроба буде за розкладом.
 */
export async function refreshWhenReachable({ fetchFn, invalidate, goToLogin }: Deps): Promise<'refreshed' | 'offline' | 'signed-out'> {
	try {
		const response = await fetchFn('/ping', { redirect: 'manual', cache: 'no-store' });
		if (response.type === 'opaqueredirect') {
			goToLogin(); // сесії вже немає: сервер перенаправляє на вхід
			return 'signed-out';
		}
		if (!response.ok) return 'offline';
		await invalidate();
		return 'refreshed';
	} catch {
		return 'offline';
	}
}
