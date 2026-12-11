import { expect, test } from 'vitest';
import { decideAccess } from './google';

const allowed = new Map<string, string | null>([['yuriy@example.com', 'Юрій'], ['olena@example.com', null]]);

test('allowed email gets configured name', () => {
	expect(decideAccess({ sub: '1', email: 'Yuriy@Example.com', email_verified: true, given_name: 'Yurii', picture: 'https://p/1' }, allowed))
		.toEqual({ ok: true, email: 'yuriy@example.com', displayName: 'Юрій', pictureUrl: 'https://p/1' });
});

test('no configured name falls back to given_name, then to the email local part', () => {
	expect(decideAccess({ sub: '2', email: 'olena@example.com', email_verified: true, given_name: 'Olena' }, allowed))
		.toMatchObject({ displayName: 'Olena', pictureUrl: null });
	expect(decideAccess({ sub: '2', email: 'olena@example.com', email_verified: true }, allowed)).toMatchObject({ displayName: 'olena' });
});

test.each([
	[{ sub: '3', email: 'stranger@example.com', email_verified: true }],
	[{ sub: '1', email: 'yuriy@example.com', email_verified: false }],
	[{ sub: '1', email: 'yuriy@example.com' }],
	[{ sub: '4' }]
])('denied: %j', (claims) => {
	expect(decideAccess(claims, allowed)).toEqual({ ok: false });
});
