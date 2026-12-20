import { fmtDuration } from './format';
import { failCount, longestOk, stateOf } from './session';
import type { Exit, SessionState } from './types';

/** Фраза про безпечну відлучку за найдовшим вдалим виходом. */
export function quipSafe(sec: number): string {
	if (sec < 30) return 'Цього вистачить, щоб зачинити двері. І одразу відчинити.';
	if (sec < 120) return 'Сміття винести вже можна. Бігом і без розмов із сусідами.';
	if (sec < 600) return 'Кава з автомата внизу вже реальна. Латте ще ні.';
	if (sec < 1800) return 'Магазин біля дому, але лише якщо без черги.';
	return 'Кіно без Рутіка. Короткометражне.';
}

export const QUIP_OUT: readonly string[] = [
	'Стійте під дверима з незворушним обличчям. Сусіди звикнуть.',
	'Так, ви доросла людина, яка ховається від власної собаки.',
	'Рутік, імовірно, спить. Ви, імовірно, ні.',
	'Якщо хтось спитає, ви чекаєте ліфт.',
	'Кевін упорався сам. Рутік теж зможе, але без пасток.'
];

const QUIP_RES: Record<SessionState, readonly [string, string]> = {
	С: ['Жодного гавкоту. Сусіди не знають, кому дякувати.', 'Спокійна, як удав. Конг заслужено.'],
	Н: ['Трималася як могла. Ви теж.', 'Нервувала, але мовчки. Це вже дипломатія.'],
	З: ['Був зрив. Буває: Кевін теж не одразу опанував себе.', 'Рутік нагадала, хто в домі головний. Завтра легше.']
};

/** Фрази етапів 0 і 1 для рядка під карткою. */
export const STAGE_QUIP: Record<0 | 1, string> = {
	0: 'Поки що незрозуміло, скільки Рутік витримує сама. І хто тут кого тренує.',
	1: 'Взяли ключі й нікуди не пішли. Рутік вважає вас дивними, і це частина плану.'
};

export function quipOut(n: number): string {
	return QUIP_OUT[n % QUIP_OUT.length];
}

/** Фраза підсумку за номером (кількість виходів): підсумок і Slack показують одну й ту саму. */
export function quipResult(state: SessionState, exits: number): string {
	return QUIP_RES[state][exits % 2];
}

/** Рядок про наслідок на підсумку (таблиця специфікації). */
export function effectText(a: { state: SessionState; longest: number; target: number; streak: number; twoFails: boolean }): string {
	if (a.state === 'С') {
		return a.longest >= a.target
			? `Сесія в залік: ${a.streak} з 3 поспіль на цілі.`
			: `До цілі етапу ще ${fmtDuration(a.target - a.longest)}.`;
	}
	if (a.state === 'Н') return 'У залік «3 поспіль» не йде: була напруга.';
	return a.twoFails
		? 'Друга сесія зі зривом поспіль: на головному екрані чекає порада.'
		: 'Лічильник «3 поспіль» почнеться заново.';
}

/** Сповіщення в Slack після сесії. */
export function slackSessionText(a: { by: string; stage: number; exits: Exit[]; target: number; streak: number }): string {
	const state = stateOf(a.exits), longest = longestOk(a.exits), fails = failCount(a.exits);
	const tail = state === 'С'
		? (longest >= a.target ? `${a.streak} з 3 поспіль на цілі` : `до цілі ще ${fmtDuration(a.target - longest)}`)
		: state === 'Н' ? 'була напруга, у залік не йде' : 'лічильник «3 поспіль» з нуля';
	return `🏠 Сам удома · ${a.by} · етап ${a.stage} · найдовший вихід ${fmtDuration(longest)} · виходів ${a.exits.length}, ${fails ? `зривів ${fails}` : 'без зривів'} · ${tail}. ${quipResult(state, a.exits.length)}`;
}

export function slackProbeText(by: string, sec: number): string {
	return `🏠 Сам удома · ${by} · пробний вихід: ${fmtDuration(sec)} до першого гавкоту.`;
}
