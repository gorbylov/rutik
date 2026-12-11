// Допоміжні значення лише для тестів.
import { localToUtc } from './time';
import type { Settings, Walk } from './types';

export const S: Settings = {
	tz: 'Europe/Kyiv',
	slotDefaults: [480, 840, 1200],
	graceMin: 30,
	shiftMin: 60,
	maxIntervalMin: 480,
	quiet: { startMin: 1320, endMin: 420 }
};

/** Момент за київським часом: k('2026-12-11T14:10'). */
export function k(iso: string): Date {
	const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(iso);
	if (!m) throw new Error(`bad test time ${iso}`);
	return localToUtc(+m[1], +m[2], +m[3], +m[4], +m[5], S.tz);
}

let nextId = 1;
export function w(iso: string, peeCount = 2, pooCount = 1, userId = 1): Walk {
	const at = k(iso);
	return { id: nextId++, walkedAt: at, userId, peeCount, pooCount, createdAt: at };
}

/** По три прогулянки (07:45, 14:10, 20:10) на кожен із `days` днів перед 2026-12-11. */
export function history(days: number): Walk[] {
	const out: Walk[] = [];
	for (let d = days; d >= 1; d--) {
		const date = new Date(Date.UTC(2026, 11, 11 - d)).toISOString().slice(0, 10);
		out.push(w(`${date}T07:45`), w(`${date}T14:10`), w(`${date}T20:10`));
	}
	return out;
}
