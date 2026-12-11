import type { SessionUser } from '../src/lib/server/auth/session';

export function fd(fields: Record<string, string>): FormData {
	const form = new FormData();
	for (const [key, value] of Object.entries(fields)) form.set(key, value);
	return form;
}

/** Мінімальна подія запиту для виклику load і form actions у тестах. */
export function event(user: SessionUser, fields: Record<string, string> = {}, search = ''): never {
	const url = new URL(`http://localhost/${search}`);
	return {
		locals: { user },
		url,
		request: new Request(url, { method: 'POST', body: fd(fields) })
	} as never;
}
