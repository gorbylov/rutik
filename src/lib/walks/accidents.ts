// «Сталося вдома»: місця й тексти. Чисті функції.
import { marks } from './format';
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
