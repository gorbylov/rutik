// Низка серій, що продовжують одна одну після поділів. Чисті функції.
import type { Series } from './types';

const bare = ({ links: _, ...s }: Series): Series => s;

/** Низка, до якої належить серія, за порядком; s у ній — той самий об’єкт. */
export const chainOf = (s: Series): Series[] => (s.links ? [...s.links.before, s, ...s.links.after] : [s]);

/**
 * Дає кожній серії решту її низки за посиланнями continuedBy. Порядок списку не міняється.
 * Посилання на серію, якої в списку немає, нічого не означає.
 */
export function linked(list: Series[]): Series[] {
	const plain = list.map(bare);
	const byId = new Map(plain.map((s) => [s.id, s]));
	const before = new Map(plain.flatMap((s) => (s.continuedBy !== null && byId.has(s.continuedBy) ? [[s.continuedBy, s] as const] : [])));
	const walk = (from: Series, step: (s: Series) => Series | undefined) => {
		const seen = new Set([from]);
		for (let s = step(from); s && !seen.has(s); s = step(s)) seen.add(s);
		return [...seen].slice(1);
	};
	return plain.map((s) => {
		const links = {
			before: walk(s, (x) => before.get(x.id)).reverse(),
			after: walk(s, (x) => (x.continuedBy === null ? undefined : byId.get(x.continuedBy)))
		};
		return links.before.length || links.after.length ? { ...s, links } : s;
	});
}
