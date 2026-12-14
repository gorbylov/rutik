// «Сталося вдома»: місця й тексти. Чисті функції.
import { marks, marksLabel } from './format';
import { fmtTime } from './time';
import type { Settings } from './types';

export const PLACES = ['floor', 'sofa', 'bed'] as const;
export type Place = (typeof PLACES)[number];

export type Accident = {
	id: number;
	happenedAt: Date;
	userId: number;
	place: Place;
	peeCount: number;
	pooCount: number;
	createdAt: Date;
};

const NAMES: Record<Place, [name: string, into: string]> = {
	floor: ['підлога', 'на підлогу'],
	sofa: ['диван', 'на диван'],
	bed: ['ліжко', 'на ліжко']
};

export function isPlace(value: unknown): value is Place {
	return typeof value === 'string' && (PLACES as readonly string[]).includes(value);
}

/** Назва на кнопці: «диван». */
export function placeName(place: Place): string {
	return NAMES[place][0];
}

/** У реченні: «на диван». */
export function placeInto(place: Place): string {
	return NAMES[place][1];
}

export function slackAccidentText(a: Accident, userName: string, s: Settings): string {
	return `😤 Рутік нашкодила ${placeInto(a.place)} о ${fmtTime(a.happenedAt, s.tz)} · ${userName} · ${marks(a)}`;
}

/** Клавіатура у виборі місця: стрілки по колу, Home і End; інші клавіші — null. */
export function nextPlace(current: Place, key: string): Place | null {
	const i = PLACES.indexOf(current);
	if (key === 'ArrowRight' || key === 'ArrowDown') return PLACES[(i + 1) % PLACES.length];
	if (key === 'ArrowLeft' || key === 'ArrowUp') return PLACES[(i + PLACES.length - 1) % PLACES.length];
	if (key === 'Home') return PLACES[0];
	if (key === 'End') return PLACES[PLACES.length - 1];
	return null;
}

type Counts = { peeCount: number; pooCount: number };

/** Назви кнопок зміни для читача екрана: усе, що видно оком. */
export function walkLabel(w: Counts & { time: string; userName: string }): string {
	return `Змінити прогулянку о ${w.time}: ${w.userName}, ${marksLabel(w)}`;
}

export function accidentLabel(a: Counts & { time: string; userName: string; place: Place }): string {
	return `Змінити запис «вдома» о ${a.time}: ${placeInto(a.place)}, ${a.userName}, ${marksLabel(a)}`;
}
