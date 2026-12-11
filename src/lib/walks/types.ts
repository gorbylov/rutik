/** Слот дня: 0 ранок, 1 день, 2 вечір. */
export type Slot = 0 | 1 | 2;
export const SLOT_NAMES = ['morning', 'day', 'evening'] as const;

export type Walk = {
	id: number;
	walkedAt: Date;
	userId: number;
	peeCount: number;
	pooCount: number;
	createdAt: Date;
};

export type Settings = {
	tz: string;
	/** Стартовий час слотів у хвилинах від місцевої опівночі. */
	slotDefaults: [number, number, number];
	graceMin: number;
	shiftMin: number;
	maxIntervalMin: number;
	/** Тихі години; 22:00-07:00 це { startMin: 1320, endMin: 420 }. */
	quiet: { startMin: number; endMin: number };
};
