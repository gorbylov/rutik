import { MAX_EXIT_SEC, nextExit } from './session';
import type { Exit, ExitResult } from './types';

export const LIVE_KEY = 'rutik:alone-live';

export type Live = {
	clientId: string; stage: number; probe: boolean; base: number; target: number | null;
	startedAt: number; exits: Exit[];
	/** Вихід триває: t0 — момент натискання (мс), goal — план у секундах (0 для пробного). */
	out: { t0: number; goal: number; why: string } | null;
	/** Початок паузи після останнього виходу (мс) або null. */
	restAt: number | null;
};

export function startLive(a: { clientId: string; stage: number; probe: boolean; base: number; target: number | null; now: number }): Live {
	return { clientId: a.clientId, stage: a.stage, probe: a.probe, base: a.base, target: a.target, startedAt: a.now, exits: [], out: null, restAt: null };
}

/** «Я за дверима»: план береться з nextExit(base, target, exits); перший вихід задає початок сесії. */
export function goOut(live: Live, now: number): Live {
	const { s, why } = nextExit(live.base, live.target, live.exits);
	return { ...live, startedAt: live.exits.length ? live.startedAt : now, out: { t0: now, goal: s, why } };
}

/** Повернення: тривалість = max(1, round((now − t0) / 1000)); без запущеного виходу повертає live як є. */
export function comeBack(live: Live, result: ExitResult, now: number): Live {
	if (!live.out) return live;
	const s = Math.min(MAX_EXIT_SEC, Math.max(1, Math.round((now - live.out.t0) / 1000)));
	return { ...live, exits: [...live.exits, { s, r: result }], out: null, restAt: now };
}

export function cancelExit(live: Live): Live {
	return { ...live, out: null };
}

/** Вихід довший за MAX_EXIT_SEC уже не вихід: скасовуємо. */
export function expireExit(live: Live, now: number): Live {
	return live.out && now - live.out.t0 > MAX_EXIT_SEC * 1000 ? cancelExit(live) : live;
}

/** Збережений запис без жодного виходу (не запущеного й не завершеного) чи з іншого етапу застарів. */
export function isStale(live: Live, page: { stage: number }): boolean {
	if (live.exits.length) return false;
	return !live.out || live.stage !== page.stage;
}

/** Секунди запущеного виходу (≥ 0) або 0. */
export function outSec(live: Live, now: number): number {
	return live.out ? Math.max(0, Math.floor((now - live.out.t0) / 1000)) : 0;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESULTS: readonly unknown[] = ['calm', 'tense', 'fail'];

/** Рядок зі сховища → стан; null для порожнього, зіпсованого чи неповного запису. */
export function parseLive(raw: string | null): Live | null {
	if (!raw) return null;
	let d: unknown;
	try { d = JSON.parse(raw); } catch { return null; }
	if (typeof d !== 'object' || d === null || Array.isArray(d)) return null;
	const o = d as Record<string, unknown>;
	if (typeof o.clientId !== 'string' || !UUID.test(o.clientId)) return null;
	if (!isInt(o.stage, 0, 7) || typeof o.probe !== 'boolean') return null;
	if (!isNum(o.base) || o.base < 0 || !isInt(o.startedAt, 0, Number.MAX_SAFE_INTEGER)) return null;
	if (o.target !== null && !isInt(o.target, 1, Number.MAX_SAFE_INTEGER)) return null;
	if (!Array.isArray(o.exits)) return null;
	const exits: Exit[] = [];
	for (const e of o.exits) {
		if (typeof e !== 'object' || e === null) return null;
		const { s, r } = e as Record<string, unknown>;
		if (!isInt(s, 1, MAX_EXIT_SEC) || !RESULTS.includes(r)) return null;
		exits.push({ s, r: r as ExitResult });
	}
	let out: Live['out'] = null;
	if (o.out !== null) {
		if (typeof o.out !== 'object' || Array.isArray(o.out)) return null;
		const { t0, goal, why } = o.out as Record<string, unknown>;
		if (!isNum(t0) || !isNum(goal) || goal < 0 || typeof why !== 'string') return null;
		out = { t0, goal, why };
	}
	if (o.restAt !== null && !isNum(o.restAt)) return null;
	return { clientId: o.clientId, stage: o.stage, probe: o.probe, base: o.base, target: o.target, startedAt: o.startedAt, exits, out, restAt: o.restAt };
}
