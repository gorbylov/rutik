// Типи розділу «Здоров'я»: таблетки й вакцини.
export type Kind = 'pill' | 'vaccine';
export type MonthMode = 'date' | 'nth' | 'last';
export type End = { type: 'never' } | { type: 'until'; date: string } | { type: 'count'; count: number };
/** weekdays: за зростанням, непорожній для week, інакше []. mode має значення лише для month. */
export type Rec = { freq: 'day' | 'week' | 'month' | 'year'; n: number; weekdays: number[]; mode: MonthMode; end: End };
export type SeriesInput = { kind: Kind; title: string; note: string; start: string; times: string[]; rec: Rec | null; notify: number[] };
export type Override = { keyDate: string; keyIdx: number; cancelled: boolean; date: string; time: string | null; title: string; booked: boolean };
/** givenAt — місцевий час самого запису 'YYYY-MM-DDTHH:MM'. */
export type Dose = { keyDate: string; keyIdx: number; givenDate: string; givenAt: string; userId: number; userName: string; note: string };
/**
 * activeFrom: недані події з keyDate до цього дня сховані (день за правилом, а не після перенесення).
 * createdAt — місцевий 'YYYY-MM-DDTHH:MM'.
 * continuedAt — такий самий момент, коли графік продовжує інша серія.
 * Поки є посилання continuedBy, про передачу каже сама та серія, а момент чекає на випадок, якщо її видалять:
 * відтоді ця про недане вже не просить.
 */
export type Series = SeriesInput & {
	id: number;
	activeFrom: string | null;
	createdAt: string;
	continuedAt: string | null;
	continuedBy: number | null;
	overrides: Override[];
	doses: Dose[];
	links?: Links;
};
/** Решта низки, утвореної поділами: раніші й пізніші серії, за порядком. Рахується під час читання (chain.ts), у базу не пишеться. */
export type Links = { before: Series[]; after: Series[] };
export type Key = { seriesId: number; keyDate: string; keyIdx: number };
export type Occurrence = Key & { kind: Kind; title: string; date: string; time: string | null; booked: boolean; orphan: boolean; dose: Dose | null };
/** Ключ разом із датою й годиною, які людина бачила: після зміни годин той самий номер означає іншу. */
export type SeenKey = Key & { seen: { date: string; time: string | null } };
export type LocalNow = { date: string; min: number };
