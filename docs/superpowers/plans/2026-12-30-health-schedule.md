# Таблетки й вакцини: план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** У застосунку є розділ «Здоров'я»: графік таблеток і вакцин із повтореннями, як у Google Calendar, позначка «дано» без подвійних записів, підказка на головній і нагадування в Slack.

**Architecture:** У базі лежать правило серії, винятки й записи «дано»; події обчислюють чисті функції в `src/lib/health/`, спільні для сервера й браузера. Кожна зміна йде через одну транзакцію `mutate`, що блокує серію, застосовує чисту функцію з `edit.ts` і запам'ятовує попередній стан для «Скасувати». Нагадування додаються окремим кроком до наявного щохвилинного планувальника.

**Tech Stack:** SvelteKit 3 (Svelte 5 runes), TypeScript, PostgreSQL 16 + Drizzle, Vitest. Нових залежностей немає.

**Spec:** `docs/superpowers/specs/2026-12-30-health-schedule-design.md`. Прототип: `docs/prototype/health-calendar.html` — взірець розмітки, стилів і текстів. Де вони розходяться, діє специфікація.

## Global Constraints

- Тест спершу: кожен тест має впасти до реалізації. Команди: `npm run test:unit`, `npm run test:db` (потрібна база з `docker-compose.dev.yml`), `npm run check` (0 помилок, 0 попереджень).
- Нових npm-залежностей не додавати. `.svelte`-файли перевіряє `npm run check`; екрани в браузері перевіряє ведучий після всіх завдань.
- День **календарний** у поясі `config.settings.tz`, не `dogDate`. Дати — рядки `YYYY-MM-DD`, години — `HH:MM`, обидва місцеві. Тиждень починається з понеділка (0 … 6).
- Чисті функції не читають годинник: час завжди параметр `now: LocalNow`.
- Межі: назва 1–60, опис і примітка до 300 символів; N 1–99; разів 1–365; годин 0–4, усі різні; сповіщення лише `0, 30, 60, 1440, 10080, 20160`; дати 2000-01-01 … 2100-12-31.
- Тексти українською, дослівно зі специфікації, потім із прототипу. Апостроф у текстах інтерфейсу — `’`.
- Лише токени з `docs/design-system/tokens.css` і класи з `src/app.css`; hex-кольорів немає. Жовта дія на екрані чи в шторці одна.
- Імпорти: у `src/routes` і компонентах `#lib/...ts`, усередині `src/lib` відносні без розширення. Коментарі українською, короткі.
- Імпорти й `beforeEach` у тестах брати за зразком сусідніх (`test/db.ts`, `test/event.ts`, `src/routes/schedule/page.server.db.test.ts`).
- Прогноз прогулянок і їхні нагадування не міняються.
- Коміти закінчуються рядком `Co-Authored-By:` з назвою моделі, яка писала код. Не пушити.

## Review Focus

- **Двоє натиснули «дано» одночасно:** один запис, одне повідомлення в Slack, друга людина бачить «Вже дано: {ім'я}, {час}». Тести в Task 4 і Task 6.
- **Сервер перезапустився або подію щойно створили:** старі нагадування не сиплються пачкою, надіслане не повторюється. Тести в Task 5.
- **Серія, відкрита в однієї людини, тим часом змінена чи видалена іншою:** «Графік змінився. Перевірте список.», у базі нічого не змінено. Тести в Task 4 і Task 6.
- **Давно забута вакцина (прострочена на місяці):** видна як прострочена й на головній, і в розділі, але в Slack мовчить після 7 днів. Тести в Task 2 і Task 5.
- **Сміття у формі серії** (зіпсований JSON, 13-й місяць, 25:00, порожні дні тижня, рядок замість числа): 400 і незмінна база. Тести в Task 3 і Task 6.

## Файли

| файл | за що відповідає |
| --- | --- |
| `src/lib/health/types.ts` | типи серії, винятку, запису, події |
| `src/lib/health/dates.ts` | дати, місяці, «через N днів» |
| `src/lib/health/recurrence.ts` | дні серії, події проміжку, правило словами |
| `src/lib/health/status.ts` | стани, список екрана, позначка головної |
| `src/lib/health/input.ts` | перевірка форми серії |
| `src/lib/health/edit.ts` | зміна, поділ, видалення, зсув серії |
| `src/lib/health/reminders.ts` | які нагадування мають піти зараз і тексти Slack |
| `src/lib/server/health/repo.ts` | запити й транзакції |
| `src/lib/server/health/undo.ts` | пам'ять для «Скасувати» |
| `src/lib/server/health/actions.ts` | дії форм, спільні для `/` і `/health` |
| `src/lib/components/Health*.svelte` | шторки й рядок події |
| `src/routes/health/` | сторінка |

Перед Task 1 закомітити специфікацію, план і прототип: `docs: health schedule design, plan and prototype`.

---

### Task 1: Повторення

**Files:**
- Create: `src/lib/health/types.ts`, `src/lib/health/dates.ts`, `src/lib/health/recurrence.ts`, `src/lib/health/testkit.ts`
- Test: `src/lib/health/dates.test.ts`, `src/lib/health/recurrence.test.ts`

**Interfaces:**
- Consumes: `addDays`, `localParts` з `src/lib/walks/time.ts`; `weekdayOf`, `DAY_SHORT` з `src/lib/walks/schedule.ts`.
- Produces:

```ts
// types.ts
export type Kind = 'pill' | 'vaccine';
export type MonthMode = 'date' | 'nth' | 'last';
export type End = { type: 'never' } | { type: 'until'; date: string } | { type: 'count'; count: number };
/** weekdays: за зростанням, непорожній для week, інакше []. mode має значення лише для month. */
export type Rec = { freq: 'day' | 'week' | 'month' | 'year'; n: number; weekdays: number[]; mode: MonthMode; end: End };
export type SeriesInput = { kind: Kind; title: string; note: string; start: string; times: string[]; rec: Rec | null; notify: number[] };
export type Override = { keyDate: string; keyIdx: number; cancelled: boolean; date: string; time: string | null; title: string; booked: boolean };
/** givenAt — місцевий час самого запису 'YYYY-MM-DDTHH:MM'. */
export type Dose = { keyDate: string; keyIdx: number; givenDate: string; givenAt: string; userId: number; userName: string; note: string };
/** createdAt — місцевий 'YYYY-MM-DDTHH:MM'. */
export type Series = SeriesInput & { id: number; activeFrom: string | null; createdAt: string; overrides: Override[]; doses: Dose[] };
export type Key = { seriesId: number; keyDate: string; keyIdx: number };
export type Occurrence = Key & { kind: Kind; title: string; date: string; time: string | null; booked: boolean; orphan: boolean; dose: Dose | null };
export type LocalNow = { date: string; min: number };

// dates.ts
export function localNow(ts: Date, tz: string): LocalNow;
/** n місяців уперед; якщо числа в місяці немає — останній день. */
export function addMonths(date: string, n: number): string;
export function daysBetween(a: string, b: string): number;
/** '30 грудня'; рік додається, якщо він не такий, як у today: '9 січня 2027'. */
export function fmtDate(date: string, today: string): string;
/** 'сьогодні', 'завтра', 'вчора', 'через 13 днів', '4 дні тому'. */
export function relDay(date: string, today: string): string;
export function nDays(n: number): string; // '1 день', '4 дні', '13 днів', '21 день'

// recurrence.ts
/** Дні за правилом від start до upto включно, без винятків. */
export function seriesDates(s: Pick<SeriesInput, 'start' | 'rec'>, upto: string): string[];
/** Події з датою (після перенесення) у [from, to], за датою й часом; без часу — перші. */
export function occurrences(list: Series[], from: string, to: string): Occurrence[];
export function findOccurrence(s: Series, key: Key): Occurrence | null;
/** Режими, можливі для дати: date завжди; nth, якщо тиждень місяця 1–4; last, якщо день тижня останній. */
export function monthModes(date: string): MonthMode[];
export function ruleText(s: Pick<SeriesInput, 'start' | 'rec'>, today: string): string;

// testkit.ts
/** Серія за замовчуванням: id 1, pill, 'Від кліщів', start '2026-07-30', без годин, щомісяця date never, notify [0], createdAt '2026-01-01T00:00'. */
export function series(p?: Partial<Series>): Series;
export function rec(p?: Partial<Rec>): Rec;
export function at(iso: string): LocalNow;          // at('2026-12-30T09:00')
export function dose(keyDate: string, p?: Partial<Dose>): Dose; // givenDate = keyDate, userId 1, 'Юра'
```

Правила `occurrences`: скасована подія без запису не з'являється; недана подія з датою раніше за `activeFrom` не з'являється; запис, ключа якого правило не дає, з'являється з `orphan: true`, `time: null`, `date = givenDate`. Переносити подію можна як завгодно далеко, тому винятки з датою в проміжку перевіряти окремо від `seriesDates(to)`, а не через запас днів.

- [ ] **Step 1: Написати тести, що падають**

```ts
// recurrence.test.ts
const first = (start: string, r: Partial<Rec>, n: number) => seriesDates({ start, rec: rec(r) }, '2040-01-01').slice(0, n);
test('a short month uses its last day and the original day returns', () => {
	expect(first('2027-01-31', { freq: 'month' }, 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
	expect(first('2026-11-30', { freq: 'month', n: 3 }, 4)).toEqual(['2026-11-30', '2027-02-28', '2027-05-30', '2027-08-30']);
});
test('29 February', () => {
	expect(first('2028-02-29', { freq: 'year' }, 5)).toEqual(['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
});
test('last and fourth Wednesday', () => {
	expect(first('2026-12-30', { freq: 'month', mode: 'last' }, 4)).toEqual(['2026-12-30', '2027-01-27', '2027-02-24', '2027-03-31']);
	expect(first('2027-01-27', { freq: 'month', mode: 'nth' }, 4)).toEqual(['2027-01-27', '2027-02-24', '2027-03-24', '2027-04-28']);
});
test('weekdays: every second week, and days before the start are skipped', () => {
	expect(first('2026-12-30', { freq: 'week', n: 2, weekdays: [2, 4] }, 5)).toEqual(['2026-12-30', '2027-01-01', '2027-01-13', '2027-01-15', '2027-01-27']);
	expect(first('2026-12-30', { freq: 'week', weekdays: [0, 2] }, 4)).toEqual(['2026-12-30', '2027-01-04', '2027-01-06', '2027-01-11']);
});
test('ends: until is inclusive, count counts days', () => {
	expect(first('2026-12-28', { freq: 'day', end: { type: 'until', date: '2026-12-30' } }, 9)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30']);
	const s = series({ start: '2026-12-28', times: ['08:00', '20:00'], rec: rec({ freq: 'day', end: { type: 'count', count: 7 } }) });
	const o = occurrences([s], '2026-12-01', '2027-02-01');
	expect([o.length, o.at(-1)!.date, o.at(-1)!.time, o.at(-1)!.keyIdx]).toEqual([14, '2027-01-03', '20:00', 1]);
});
test('no repeat gives one day', () => { expect(seriesDates({ start: '2026-12-30', rec: null }, '2040-01-01')).toEqual(['2026-12-30']); });
test('a clock change does not move the hour', () => {
	const s = series({ start: '2027-03-27', times: ['08:00'], rec: rec({ freq: 'day' }) });
	expect(occurrences([s], '2027-03-27', '2027-03-29').map((o) => `${o.date} ${o.time}`)).toEqual(['2027-03-27 08:00', '2027-03-28 08:00', '2027-03-29 08:00']);
});
test('overrides: moved keeps its key, cancelled disappears', () => {
	const moved = { keyDate: '2026-12-30', keyIdx: 0, cancelled: false, date: '2027-06-05', time: '10:00', title: 'Від кліщів', booked: true };
	const s = series({ overrides: [moved, { ...moved, keyDate: '2027-01-30', cancelled: true }] });
	expect(occurrences([s], '2026-12-01', '2027-02-27')).toEqual([]);
	expect(occurrences([s], '2027-06-05', '2027-06-05')).toMatchObject([{ keyDate: '2026-12-30', time: '10:00', booked: true }]);
});
test('a dose outside the rule stays as an orphan; undone days before activeFrom are hidden', () => {
	const s = series({ start: '2026-10-05', activeFrom: '2026-12-01', doses: [dose('2026-10-17')] });
	expect(occurrences([s], '2026-10-01', '2026-12-31').map((o) => [o.date, o.orphan])).toEqual([['2026-10-17', true], ['2026-12-05', false]]);
});
test('monthModes', () => {
	expect(monthModes('2026-12-30')).toEqual(['date', 'last']);
	expect(monthModes('2027-01-27')).toEqual(['date', 'nth', 'last']);
	expect(monthModes('2026-12-09')).toEqual(['date', 'nth']);
});
test.each([
	['2026-12-30', null, 'не повторюється'],
	['2026-12-30', rec({ freq: 'day' }), 'щодня'],
	['2026-12-30', rec({ freq: 'day', n: 3 }), 'кожні 3 дні'],
	['2026-12-30', rec({ freq: 'week', weekdays: [2] }), 'щотижня в середу'],
	['2026-12-30', rec({ freq: 'week', n: 2, weekdays: [2, 4] }), 'кожні 2 тижні: ср, пт'],
	['2026-12-30', rec({ freq: 'month' }), 'щомісяця 30 числа'],
	['2026-12-30', rec({ freq: 'month', mode: 'last' }), 'щомісяця в останню середу'],
	['2027-01-26', rec({ freq: 'month', mode: 'nth' }), 'щомісяця в четвертий вівторок'],
	['2026-12-30', rec({ freq: 'year' }), 'щороку 30 грудня'],
	['2026-12-28', rec({ freq: 'day', end: { type: 'count', count: 7 } }), 'щодня, 7 разів'],
	['2026-12-28', rec({ freq: 'day', end: { type: 'until', date: '2027-01-03' } }), 'щодня, до 3 січня 2027']
])('ruleText %#', (start, r, text) => { expect(ruleText({ start, rec: r }, '2026-12-30')).toBe(text); });

// dates.test.ts
test('relDay', () => {
	expect(['2026-12-30', '2026-12-31', '2026-12-29', '2027-01-12', '2026-12-26'].map((d) => relDay(d, '2026-12-30')))
		.toEqual(['сьогодні', 'завтра', 'вчора', 'через 13 днів', '4 дні тому']);
});
test('fmtDate', () => { expect([fmtDate('2026-12-30', '2026-12-30'), fmtDate('2027-01-09', '2026-12-30')]).toEqual(['30 грудня', '9 січня 2027']); });
test('nDays', () => { expect([1, 4, 11, 21].map(nDays)).toEqual(['1 день', '4 дні', '11 днів', '21 день']); });
test('localNow uses the calendar day after midnight', () => {
	expect(localNow(new Date('2026-12-30T22:15:00Z'), 'Europe/Kyiv')).toEqual({ date: '2026-12-31', min: 15 });
});
```

- [ ] **Step 2: `npm run test:unit` — нові тести падають (модулів немає).**
- [ ] **Step 3: Реалізувати `types.ts`, `dates.ts`, `testkit.ts`, `recurrence.ts`.** Місяці й роки рахувати від `start`, а не від попередньої події, інакше після лютого губиться 31 число.
- [ ] **Step 4: `npm run test:unit` і `npm run check` зелені.**
- [ ] **Step 5: Коміт** `feat: health recurrence rules`.

---

### Task 2: Стани, список і позначка головної

**Files:**
- Create: `src/lib/health/status.ts`
- Test: `src/lib/health/status.test.ts`

**Interfaces:**
- Consumes: усе з Task 1.
- Produces:

```ts
export type Status = 'done' | 'due' | 'late' | 'missed' | 'plan';
/** Єдина подія серії, яка чекає: остання, час якої настав, якщо вона не дана. */
export function pendingOf(s: Series, now: LocalNow): Occurrence | null;
export function statusOf(o: Occurrence, s: Series, now: LocalNow): Status;
/** Наступна недана подія строго після o; null, якщо немає. */
export function nextAfter(s: Series, o: Occurrence): Occurrence | null;
/** Остання подія із записом, за givenAt. */
export function lastDose(s: Series): Dose | null;
export type Row = { o: Occurrence; status: Status; caption: string };
export type Agenda = { pinned: Row[]; days: { date: string; rows: Row[] }[] };
/** month: 'YYYY-MM' → від першого числа; null → від сьогодні. До 45 днів із подіями, до 400 днів уперед. */
export function agenda(list: Series[], now: LocalNow, month: string | null): Agenda;
export type Chip = { tone: 'plain' | 'late' | 'done'; text: string; key: Key | null }; // key null → посилання на /health
export function homeChip(list: Series[], now: LocalNow): Chip | null;
```

Визначення: подія настає о своїй годині, а без години о 00:00; `late` — минуло ≥ 1440 хв. Для `freq 'day'` з `n 1` подія перестає чекати через 1440 хв (стає `missed`). `pinned` — події, що чекають, з датою раніше за сьогодні. Вакцина потрапляє в позначку, якщо вона в майбутньому, без запису й `booked`, а момент її найранішого сповіщення (`max(notify)`; без години відлік від 09:00) вже настав.

`caption` (після години й коми, якщо година є): `дано, {ім'я}`; `прострочено {N днів}`; `не дано`; `час дати` (для вчорашньої — `вчора, час дати`); `relDay` для планової без години, порожньо з годиною; `записані до лікаря` для `booked`.

- [ ] **Step 1: Написати тести, що падають**

```ts
const course = (p: Partial<Series> = {}) => series({ id: 5, title: 'Антибіотик', start: '2026-12-28', times: ['08:00', '22:30'], rec: rec({ freq: 'day', end: { type: 'count', count: 3 } }), ...p });
const keyOf = (o: Occurrence | null) => o && `${o.keyDate}/${o.keyIdx}`;
test('the evening dose waits past midnight until the next one', () => {
	expect(keyOf(pendingOf(course(), at('2026-12-29T00:15')))).toBe('2026-12-28/1');
	expect(keyOf(pendingOf(course(), at('2026-12-29T08:00')))).toBe('2026-12-29/0');
});
test('a skipped dose becomes missed and is never pending with the next', () => {
	const s = course(), now = at('2026-12-28T23:00');
	expect(occurrences([s], '2026-12-28', '2026-12-28').map((o) => statusOf(o, s, now))).toEqual(['missed', 'due']);
});
test('the last dose of a daily course stops waiting after a day', () => {
	expect(keyOf(pendingOf(course(), at('2026-12-31T22:29')))).toBe('2026-12-30/1');
	expect(pendingOf(course(), at('2026-12-31T22:30'))).toBeNull();
});
test('a dose given out of order: a later given one closes the earlier', () => {
	expect(pendingOf(course({ doses: [dose('2026-12-28', { keyIdx: 1 })] }), at('2026-12-28T23:00'))).toBeNull();
});
test('a vaccine forgotten for months stays late', () => {
	const s = series({ kind: 'vaccine', title: 'Від сказу', start: '2026-03-06', rec: rec({ freq: 'year' }) });
	expect(statusOf(pendingOf(s, at('2026-12-30T09:00'))!, s, at('2026-12-30T09:00'))).toBe('late');
	expect(homeChip([s], at('2026-12-30T09:00'))).toMatchObject({ tone: 'late', text: '💉 Від сказу: прострочено' });
});
test('all-day: due on its day, late the next', () => {
	const s = series({ start: '2026-12-30' });
	expect(['2026-12-30T00:00', '2026-12-30T23:59', '2026-12-31T00:00'].map((t) => statusOf(pendingOf(s, at(t))!, s, at(t)))).toEqual(['due', 'due', 'late']);
});
test('home chip', () => {
	const now = at('2026-12-30T09:00'), tick = series({ start: '2026-12-30' }), c = course({ start: '2026-12-30' });
	expect(homeChip([tick], now)).toEqual({ tone: 'plain', text: '💊 Від кліщів: сьогодні', key: { seriesId: 1, keyDate: '2026-12-30', keyIdx: 0 } });
	expect(homeChip([c], now)?.text).toBe('💊 Антибіотик: о 08:00');
	expect(homeChip([tick, c], now)).toEqual({ tone: 'plain', text: '💊 2 справи', key: null });
	expect(homeChip([series({ start: '2026-12-30', doses: [dose('2026-12-30')] })], now)).toMatchObject({ tone: 'done', text: '💊 дано, Юра' });
	expect(homeChip([series({ start: '2027-01-12' })], now)).toBeNull();
	expect(homeChip([], now)).toBeNull();
});
test('a vaccine shows on home from its earliest notification until booked', () => {
	const v = series({ kind: 'vaccine', title: 'Від сказу', start: '2027-01-09', rec: rec({ freq: 'year' }), notify: [20160, 1440] });
	expect(homeChip([v], at('2026-12-26T08:59'))).toBeNull();
	expect(homeChip([v], at('2026-12-30T09:00'))?.text).toBe('💉 Від сказу: через 10 днів');
	const booked = { keyDate: '2027-01-09', keyIdx: 0, cancelled: false, date: '2027-01-08', time: '10:00', title: 'Від сказу', booked: true };
	expect(homeChip([{ ...v, overrides: [booked] }], at('2026-12-30T09:00'))).toBeNull();
});
test('agenda: overdue is pinned in any month, past months show what was given', () => {
	const s = series({ start: '2026-11-26', doses: [dose('2026-11-26')] }), now = at('2026-12-30T09:00');
	expect(agenda([s], now, null).pinned.map((r) => r.caption)).toEqual(['прострочено 4 дні']);
	expect(agenda([s], now, null).days[0].date).toBe('2027-01-26');
	const past = agenda([s], now, '2026-11');
	expect(past.pinned).toHaveLength(1);
	expect(past.days.slice(0, 2).map((d) => [d.date, d.rows[0].caption])).toEqual([['2026-11-26', 'дано, Юра'], ['2026-12-26', 'прострочено 4 дні']]);
});
test('agenda stops at 45 days with events', () => {
	expect(agenda([series({ start: '2026-12-30', rec: rec({ freq: 'day' }) })], at('2026-12-30T09:00'), null).days).toHaveLength(45);
});
```

- [ ] **Step 2: `npm run test:unit` — падають.**
- [ ] **Step 3: Реалізувати `status.ts`.**
- [ ] **Step 4: `npm run test:unit` і `npm run check` зелені.**
- [ ] **Step 5: Коміт** `feat: health statuses, agenda and home chip`.

---

### Task 3: Перевірка форми й зміна серій

**Files:**
- Create: `src/lib/health/input.ts`, `src/lib/health/edit.ts`
- Test: `src/lib/health/input.test.ts`, `src/lib/health/edit.test.ts`

**Interfaces:**
- Consumes: Task 1, `pendingOf`, `nextAfter` з Task 2.
- Produces:

```ts
// input.ts
export const NOTIFY = [0, 30, 60, 1440, 10080, 20160] as const;
export function isDate(v: unknown): v is string;  // справжня дата 2000-01-01 … 2100-12-31
export function isTime(v: unknown): v is string;  // 'HH:MM', 00:00–23:59
/** JSON із форми → нормалізована серія (обрізані рядки, відсортовані унікальні weekdays і notify, відсортовані times). */
export function parseSeries(raw: unknown): { ok: true; value: SeriesInput } | { ok: false; message: string };

// edit.ts
export type Scope = 'this' | 'next' | 'all';
/** Нові версії тієї самої серії, нові серії без id і чи видалити наявну. */
export type Change = { update: Series | null; insert: Omit<Series, 'id'>[]; remove: boolean };
/** Порівнює лише те, що діє: weekdays для week, mode для month, end завжди. */
export function sameRule(a: Rec | null, b: Rec | null): boolean;
/** Правило після перенесення дати: єдиний день тижня (якщо це день старої дати) йде за датою, неможливий режим місяця стає date. */
export function movedRec(rec: Rec | null, from: string, to: string): Rec | null;
/** Людина змінила дату, але не саме правило: sameRule(movedRec(s.rec, o.date, f.start), f.rec). */
export function ruleKept(s: Series, o: Occurrence, f: SeriesInput): boolean;
/** f.start — нова дата саме відкритої події o, а не початок серії. */
export function editSeries(s: Series, o: Occurrence, f: SeriesInput, scope: Scope, now: LocalNow): Change;
export function deleteFrom(s: Series, o: Occurrence, scope: Scope): Change;
export function bookVisit(s: Series, o: Occurrence, date: string, time: string | null): Change;
/** Чи питати про наступну дату; null, якщо питати нема про що. */
export function shiftOffer(s: Series, o: Occurrence, givenDate: string): { planned: string; shifted: string } | null;
/** Ділить серію так, що подія після o стає shifted. */
export function shiftNext(s: Series, o: Occurrence, givenDate: string): Change | null;
```

Повідомлення `parseSeries`: «Впишіть назву.», «Два однакові часи. Змініть один із них.», «Повторення закінчується раніше, ніж починається.»; на все інше «Невірні дані події.»

Правила `editSeries`:
- `this`: виняток для ключа `o` (`time = f.times[o.keyIdx] ?? f.times[0] ?? null`), `booked` зберігається; дозволено лише коли `ruleKept`, інакше кидає `Error`.
- `next`: стара серія отримує `end until` напередодні `o.keyDate`; нова починається з `f.start`, `activeFrom null`, без винятків. При `ruleKept` і `count` нова отримує `count` мінус кількість днів до `o.keyDate`. Записи з `keyDate >= o.keyDate` переходять у нову серію. Якщо днів до `o.keyDate` немає, стара видаляється.
- `all`: якщо змінився крок (порівняння з `movedRec`, без `end`), новий `start = min(f.start, дата події, що чекає, + зсув)`; інакше `start` зсувається на різницю `f.start − o.date`. Якщо змінилися дата, правило чи години: винятки скидаються, `activeFrom = min(сьогодні, дата події, що чекає, + від'ємний зсув)`. Записи не чіпаються.
- Серія без повторення завжди змінюється як `all`.

`shiftOffer`: лише без годин, `date`-режим, `day` з n > 1, `month` або `year`, `givenDate ≠ o.date`, і є наступна подія. `shifted = givenDate + крок`.

- [ ] **Step 1: Написати тести, що падають**

```ts
// edit.test.ts — «сьогодні» 2026-12-30, 09:00
const now = at('2026-12-30T09:00');
const input = (s: Series, p: Partial<SeriesInput> = {}): SeriesInput => ({ kind: s.kind, title: s.title, note: s.note, start: s.start, times: s.times, rec: s.rec, notify: s.notify, ...p });
const occ = (s: Series, keyDate: string, keyIdx = 0) => findOccurrence(s, { seriesId: s.id, keyDate, keyIdx })!;
const dates = (s: Pick<Series, 'start' | 'rec'>, n = 3) => seriesDates(s, '2030-01-01').slice(0, n);
const course = () => series({ start: '2026-12-28', times: ['08:00', '20:00'], rec: rec({ freq: 'day', end: { type: 'count', count: 7 } }), doses: [dose('2026-12-28'), dose('2026-12-31')] });

test('next: the new series gets only the remaining count and the later doses', () => {
	const s = course(), c = editSeries(s, occ(s, '2026-12-31'), input(s, { start: '2026-12-31', times: ['08:00', '21:30'] }), 'next', now);
	expect(dates(c.update!, 9)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30']);
	expect(dates(c.insert[0], 9)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
	expect([c.update!.doses.length, c.insert[0].doses.length, c.insert[0].times[1]]).toEqual([1, 1, '21:30']);
});
test('next from the first day replaces the series', () => {
	const s = course(), c = editSeries(s, occ(s, '2026-12-28'), input(s, { title: 'Інший' }), 'next', now);
	expect(c).toMatchObject({ update: null, remove: true, insert: [{ title: 'Інший' }] });
	expect(c.insert[0].doses).toHaveLength(2);
});
test('this: one override, the rest stay', () => {
	const s = course(), c = editSeries(s, occ(s, '2026-12-31', 1), input(s, { start: '2027-01-05' }), 'this', now);
	expect(c.update!.overrides).toEqual([{ keyDate: '2026-12-31', keyIdx: 1, cancelled: false, date: '2027-01-05', time: '20:00', title: s.title, booked: false }]);
	expect(c.insert).toEqual([]);
});
test('this refuses a changed rule', () => {
	const s = course();
	expect(() => editSeries(s, occ(s, '2026-12-31'), input(s, { rec: rec({ freq: 'week', weekdays: [3] }) }), 'this', now)).toThrow();
});
test('moving a weekly event to another weekday is not a rule change', () => {
	const s = series({ start: '2026-12-02', rec: rec({ freq: 'week', weekdays: [2], end: { type: 'count', count: 8 } }) }), o = occ(s, '2026-12-30');
	const f = input(s, { start: '2026-12-31', rec: { ...s.rec!, weekdays: [3] } });
	expect(ruleKept(s, o, f)).toBe(true);
	expect(editSeries(s, o, f, 'this', now).update!.overrides).toMatchObject([{ keyDate: '2026-12-30', date: '2026-12-31' }]);
	expect(dates(editSeries(s, o, f, 'next', now).insert[0], 9)).toEqual(['2026-12-31', '2027-01-07', '2027-01-14', '2027-01-21']);
	expect(editSeries(s, o, f, 'all', now).update!.start).toBe('2026-12-03');
	expect(ruleKept(s, o, { ...f, rec: { ...f.rec!, n: 2 } })).toBe(false);
});
test('all: a new step starts from the overdue event, which does not vanish', () => {
	const s = series({ start: '2026-07-26', doses: ['07', '08', '09', '10', '11'].map((m) => dose(`2026-${m}-26`)) });
	const u = editSeries(s, occ(s, '2026-12-26'), input(s, { start: '2026-12-26', rec: rec({ freq: 'month', n: 2 }) }), 'all', now).update!;
	expect(dates(u)).toEqual(['2026-12-26', '2027-02-26', '2027-04-26']);
	expect(pendingOf(u, now)?.date).toBe('2026-12-26');
	expect(u.doses).toHaveLength(5);
	expect(occurrences([u], '2026-07-01', '2026-11-30').every((o) => o.orphan && o.dose)).toBe(true);
});
test('all from a future event keeps the overdue one too', () => {
	const s = series({ start: '2026-11-26', doses: [dose('2026-11-26')] });
	const u = editSeries(s, occ(s, '2027-01-26'), input(s, { start: '2027-01-26', rec: rec({ freq: 'month', n: 2 }) }), 'all', now).update!;
	expect(pendingOf(u, now)?.date).toBe('2026-12-26');
});
test('all: a later end does not move the start; new hours create nothing in the past', () => {
	const s = course();
	expect(editSeries(s, occ(s, '2026-12-30'), input(s, { start: '2026-12-30', rec: rec({ freq: 'day', end: { type: 'count', count: 9 } }) }), 'all', now).update!.start).toBe('2026-12-28');
	const u = editSeries(s, occ(s, '2026-12-30'), input(s, { start: '2026-12-30', times: ['07:00', '20:00'] }), 'all', now).update!;
	expect(occurrences([u], '2026-12-28', '2026-12-29').filter((o) => !o.dose)).toEqual([]);
});
test('delete by scope', () => {
	const s = course();
	expect(deleteFrom(s, occ(s, '2026-12-31', 1), 'this').update!.overrides).toMatchObject([{ keyDate: '2026-12-31', keyIdx: 1, cancelled: true }]);
	expect(dates(deleteFrom(s, occ(s, '2026-12-31'), 'next').update!, 9)).toHaveLength(3);
	expect(deleteFrom(s, occ(s, '2026-12-28'), 'next').remove).toBe(true);
	expect(deleteFrom(s, occ(s, '2026-12-31'), 'all').remove).toBe(true);
});
test('bookVisit moves one event', () => {
	const s = series({ kind: 'vaccine', start: '2027-01-09', rec: rec({ freq: 'year' }) });
	expect(bookVisit(s, occ(s, '2027-01-09'), '2027-01-08', '10:00').update!.overrides).toMatchObject([{ date: '2027-01-08', time: '10:00', booked: true }]);
});
test('shift is offered for a late day and moves the following ones', () => {
	const s = series({ start: '2026-11-26', doses: [dose('2026-11-26'), dose('2026-12-26', { givenDate: '2026-12-30' })] }), o = occ(s, '2026-12-26');
	expect(shiftOffer(s, o, '2026-12-30')).toEqual({ planned: '2027-01-26', shifted: '2027-01-30' });
	expect(dates(shiftNext(s, o, '2026-12-30')!.insert[0])).toEqual(['2027-01-30', '2027-02-28', '2027-03-30']);
});
test('shift is not offered on time, daily, with hours, weekly or without a next event', () => {
	const none = (p: Partial<Series>, given = '2026-12-31') => { const s = series({ start: '2026-12-30', ...p }); return shiftOffer(s, occ(s, '2026-12-30'), given); };
	expect(none({}, '2026-12-30')).toBeNull();
	for (const p of [{ rec: rec({ freq: 'day' }) }, { times: ['08:00'] }, { rec: rec({ freq: 'week', weekdays: [2] }) }, { rec: null }] as Partial<Series>[]) expect(none(p)).toBeNull();
});

// input.test.ts
const good = { kind: 'pill', title: ' Від кліщів ', note: '', start: '2026-12-30', times: ['20:00', '08:00'], rec: { freq: 'week', n: 1, weekdays: [4, 2, 2], mode: 'date', end: { type: 'never' } }, notify: [1440, 0, 0] };
test('normalises a valid series', () => {
	expect(parseSeries(JSON.stringify(good))).toMatchObject({ ok: true, value: { title: 'Від кліщів', times: ['08:00', '20:00'], rec: { weekdays: [2, 4] }, notify: [0, 1440] } });
	expect(parseSeries(JSON.stringify({ ...good, rec: null, times: [] })).ok).toBe(true);
});
test.each([
	[{ title: '   ' }, 'Впишіть назву.'],
	[{ times: ['08:00', '08:00'] }, 'Два однакові часи. Змініть один із них.'],
	[{ rec: { ...good.rec, end: { type: 'until', date: '2026-12-29' } } }, 'Повторення закінчується раніше, ніж починається.'],
	...[
		{ title: 'х'.repeat(61) }, { note: 'х'.repeat(301) }, { kind: 'syrup' }, { start: '2026-13-01' }, { start: '2027-02-29' }, { start: '1999-12-31' },
		{ times: ['25:00'] }, { times: ['1:00', '2:00', '3:00', '4:00', '5:00'] }, { times: '08:00' }, { notify: [5] }, { rec: 'daily' },
		{ rec: { ...good.rec, weekdays: [] } }, { rec: { ...good.rec, weekdays: [7] } }, { rec: { ...good.rec, n: 0 } }, { rec: { ...good.rec, n: '2' } }, { rec: { ...good.rec, n: 100 } },
		{ rec: { ...good.rec, freq: 'month', mode: 'nth' } }, { rec: { ...good.rec, end: { type: 'count', count: 366 } } }
	].map((p) => [p, 'Невірні дані події.'] as const)
])('rejects %j', (patch, message) => { expect(parseSeries(JSON.stringify({ ...good, ...patch }))).toEqual({ ok: false, message }); });
test.each(['', 'x', '[]', 'null', null, 7])('rejects raw %s', (raw) => { expect(parseSeries(raw)).toEqual({ ok: false, message: 'Невірні дані події.' }); });
```

(30 грудня 2026 — п'ята середа, тому `nth` для неї хибний: перевіряти через `monthModes`.)

- [ ] **Step 2: `npm run test:unit` — падають.**
- [ ] **Step 3: Реалізувати `input.ts` і `edit.ts`.** Функції не змінюють вхідну серію.
- [ ] **Step 4: `npm run test:unit` і `npm run check` зелені.**
- [ ] **Step 5: Коміт** `feat: health series editing rules`.

---

### Task 4: Таблиці, репозиторій, «Скасувати»

**Files:**
- Modify: `src/lib/server/db/schema.ts`, `test/db.ts` (чотири таблиці в `TRUNCATE`)
- Create: `drizzle/0005_*.sql` і `drizzle/meta/*` (`npx drizzle-kit generate`), `src/lib/server/health/repo.ts`, `src/lib/server/health/undo.ts`
- Test: `src/lib/server/health/repo.db.test.ts`

**Interfaces:**
- Consumes: типи Task 1, `Change` з Task 3.
- Produces:

```ts
// repo.ts
export async function listSeries(): Promise<Series[]>;
export async function getSeries(id: number): Promise<Series | null>;
export async function createSeries(f: SeriesInput, now: Date): Promise<{ id: number; undoId: string }>;
/** Блокує серію (select … for update), викликає fn, застосовує Change. gone: серії немає або fn повернула null. */
export async function mutate(id: number, now: Date, fn: (s: Series) => Change | null): Promise<{ ok: true; undoId: string } | { ok: false }>;
export type GiveResult = { status: 'given'; undoId: string } | { status: 'already'; dose: Dose } | { status: 'gone' };
export async function giveDose(key: Key, a: { userId: number; givenDate: string; note: string; now: Date }): Promise<GiveResult>;
export async function removeDose(key: Key, now: Date): Promise<{ ok: true; undoId: string } | { ok: false }>;
/** false: запису для скасування немає, минула хвилина або серію відтоді змінили. */
export async function undo(undoId: string, now: Date): Promise<boolean>;
/** true, якщо позначку поставлено вперше. */
export async function markHealthReminder(r: Key & { dueAt: string; reminder: string }, now: Date): Promise<boolean>;

// undo.ts — пам'ять процесу; застосунок працює одним контейнером, після перезапуску «Скасувати» чесно відмовляє
export type UndoEntry = { ids: number[]; before: Series[]; after: Series[]; at: number };
export function remember(e: Omit<UndoEntry, 'at'>, now: Date): string; // випадковий id, до 50 записів
export function take(undoId: string, now: Date): UndoEntry | null;      // не старший за 60 с, видається один раз
```

Таблиці за розділом «Дані» специфікації: `health_items`, `health_overrides`, `health_doses`, `health_reminders_sent`. Крім названого там, `health_items.continued_at` text null (`Series.continuedAt`). Обмеження: `kind in ('pill','vaccine')`, `key_idx between 0 and 3`; усі `item_id` — `on delete cascade`; `health_doses.user_id → users.id`. `due_at` — text (`YYYY-MM-DDTHH:MM`).

- [ ] **Step 1: Написати тести, що падають**

```ts
const NOW = new Date('2026-12-30T07:00:00Z'); // 09:00 у Києві
const tick: SeriesInput = { kind: 'pill', title: 'Від кліщів', note: '', start: '2026-12-26', times: [], rec: rec({ freq: 'month' }), notify: [0] };
const key = (seriesId: number, keyDate = '2026-12-26'): Key => ({ seriesId, keyDate, keyIdx: 0 });
const give = (k: Key, userId: number, now = NOW) => giveDose(k, { userId, givenDate: '2026-12-30', note: '', now });

test('a created series round-trips with the local creation time', async () => {
	const { id } = await createSeries(tick, NOW);
	expect(await listSeries()).toEqual([{ ...tick, id, activeFrom: null, continuedAt: null, createdAt: '2026-12-30T09:00', overrides: [], doses: [] }]);
});
test('two people at once: one dose, the other learns who gave it', async () => {
	const { id } = await createSeries(tick, NOW);
	const r = await Promise.all([give(key(id), yuriy), give(key(id), olena)]);
	expect(r.map((x) => x.status).sort()).toEqual(['already', 'given']);
	const already = r.find((x) => x.status === 'already') as Extract<GiveResult, { status: 'already' }>;
	const [s] = await listSeries();
	expect(s.doses).toHaveLength(1);
	expect(already.dose).toEqual(s.doses[0]);
	expect(s.doses[0].givenAt).toBe('2026-12-30T09:00');
});
test('a dose for a day the rule does not have is gone', async () => {
	const { id } = await createSeries(tick, NOW);
	expect((await give(key(id, '2026-12-27'), yuriy)).status).toBe('gone');
	expect((await give(key(9999), yuriy)).status).toBe('gone');
});
test('a split is atomic and undo restores ids, overrides and doses', async () => {
	const { id } = await createSeries(tick, NOW);
	await give(key(id), yuriy);
	const before = await listSeries();
	const r = await mutate(id, NOW, (s) => editSeries(s, findOccurrence(s, key(id, '2027-01-26'))!, { ...tick, start: '2027-01-30' }, 'next', at('2026-12-30T09:00')));
	expect(await listSeries()).toHaveLength(2);
	expect(await undo((r as { undoId: string }).undoId, NOW)).toBe(true);
	expect(await listSeries()).toEqual(before);
});
test('undo of a delete brings the doses back', async () => {
	const { id } = await createSeries(tick, NOW);
	await give(key(id), yuriy);
	const before = await listSeries();
	const r = await mutate(id, NOW, () => ({ update: null, insert: [], remove: true }));
	expect(await listSeries()).toEqual([]);
	expect(await undo((r as { undoId: string }).undoId, NOW)).toBe(true);
	expect(await listSeries()).toEqual(before);
});
test('undo refuses after someone else changed the series, after a minute, and twice', async () => {
	const { id, undoId } = await createSeries(tick, NOW);
	await give(key(id), olena);
	expect(await undo(undoId, NOW)).toBe(false);
	expect((await listSeries())[0].doses).toHaveLength(1);
	const second = await createSeries(tick, NOW);
	expect(await undo(second.undoId, new Date(NOW.getTime() + 61_000))).toBe(false);
	const third = await createSeries(tick, NOW);
	expect([await undo(third.undoId, NOW), await undo(third.undoId, NOW)]).toEqual([true, false]);
});
test('undo keeps the marks of reminders already sent', async () => {
	const { id } = await createSeries(tick, NOW);
	const r = { ...key(id), dueAt: '2026-12-26T09:00', reminder: 'late:2026-12-30' };
	await markHealthReminder(r, NOW);
	const g = (await give(key(id), yuriy)) as { undoId: string };
	expect(await undo(g.undoId, NOW)).toBe(true);
	expect(await markHealthReminder(r, NOW)).toBe(false);
	const d = (await mutate(id, NOW, () => ({ update: null, insert: [], remove: true }))) as { undoId: string };
	expect(await undo(d.undoId, NOW)).toBe(true);
	expect(await markHealthReminder(r, NOW)).toBe(false);
});
test('mutate on a missing series or a null change does nothing', async () => {
	const { id } = await createSeries(tick, NOW);
	expect(await mutate(9999, NOW, () => ({ update: null, insert: [], remove: true }))).toEqual({ ok: false });
	expect(await mutate(id, NOW, () => null)).toEqual({ ok: false });
	expect(await listSeries()).toHaveLength(1);
});
test('a reminder is marked once per due time', async () => {
	const { id } = await createSeries(tick, NOW);
	const r = { ...key(id), dueAt: '2026-12-26T09:00', reminder: '0' };
	expect([await markHealthReminder(r, NOW), await markHealthReminder(r, NOW), await markHealthReminder({ ...r, dueAt: '2026-12-28T10:00' }, NOW)]).toEqual([true, false, true]);
});
```

- [ ] **Step 2: Додати таблиці в `schema.ts`, згенерувати міграцію, доповнити `TRUNCATE`; `npm run test:db` — нові тести падають, старі зелені.**
- [ ] **Step 3: Реалізувати `undo.ts` і `repo.ts`.** `giveDose` теж блокує рядок серії: інакше запис може потрапити в серію, яку саме ділять. `undo` порівнює поточний стан серій `ids` з `after`; при збігу видаляє їх і вставляє `before` з тими самими id в одній транзакції. `before` і `after` містять серію повністю. Позначки `health_reminders_sent` серій із `before` переживають і зміну, і видалення зі скасуванням (для видалення їх треба запам'ятати разом із `before`), інакше нагадування піде вдруге. `UndoEntry` можна доповнити полем для них.
- [ ] **Step 4: `npm run test:db` і `npm run check` зелені.**
- [ ] **Step 5: Коміт** `feat: health tables, repo and undo`.

---

### Task 5: Нагадування в Slack

**Files:**
- Create: `src/lib/health/reminders.ts`
- Modify: `src/lib/server/scheduler.ts`
- Test: `src/lib/health/reminders.test.ts`, `src/lib/server/scheduler.db.test.ts` (доповнити)

**Interfaces:**
- Consumes: Task 1, Task 2; `listSeries`, `markHealthReminder` з Task 4; `sendSlack`.
- Produces:

```ts
// reminders.ts
/** reminder: '0' | '30' | … | 'late:2026-12-30'. dueAt — час події; без години — її день і 09:00. */
export type Reminder = Key & { dueAt: string; reminder: string; text: string };
/** Нагадування, момент яких настав не раніше ніж 120 хв тому й не раніше за createdAt серії. */
export function dueReminders(list: Series[], now: LocalNow): Reminder[];
export function givenText(s: Series, o: Occurrence, userName: string, today: string): string;

// scheduler.ts
/** Повертає, скільки повідомлень надіслано. */
export async function healthTick(now: Date): Promise<number>;
```

Правила: дане, скасоване, `missed` не нагадує; `booked` не отримує 10080 і 20160; прострочене — о 09:00 щодня, коли `статус late` і минуло 1–7 днів від дати події. Тихі години не застосовуються.

- [ ] **Step 1: Написати тести, що падають**

```ts
const texts = (s: Series, t: string) => dueReminders([s], at(t)).map((r) => r.text);
const vaccine = (p: Partial<Series> = {}) => series({ kind: 'vaccine', title: 'Від сказу', start: '2027-01-09', rec: rec({ freq: 'year' }), notify: [1440, 20160], ...p });
test('texts', () => {
	expect(texts(series({ start: '2026-12-30' }), '2026-12-30T09:00')).toEqual(['💊 Від кліщів: сьогодні.']);
	expect(texts(series({ title: 'Антибіотик', start: '2026-12-30', times: ['08:00'], rec: rec({ freq: 'day' }) }), '2026-12-30T08:00')).toEqual(['💊 Антибіотик: сьогодні о 08:00.']);
	expect(texts(vaccine(), '2026-12-26T09:00')).toEqual(['💉 Від сказу: за 2 тижні, 9 січня 2027. Час записатися до лікаря.']);
	expect(texts(vaccine(), '2027-01-08T09:00')).toEqual(['💉 Від сказу: завтра.']);
	expect(texts(series({ start: '2026-12-26' }), '2026-12-30T09:00')).toEqual(['💊 Від кліщів: досі не дано, прострочено 4 дні.']);
});
test('window: from the moment for two hours', () => {
	expect(['08:59', '09:00', '11:00', '11:01'].map((t) => texts(series({ start: '2026-12-30' }), `2026-12-30T${t}`).length)).toEqual([0, 1, 1, 0]);
});
test('a series created after the moment does not remind about it', () => {
	expect(texts(series({ start: '2026-12-30', createdAt: '2026-12-30T10:00' }), '2026-12-30T10:01')).toEqual([]);
});
test('a night dose reminds in quiet hours, the 30-minute notice may be the day before', () => {
	const s = series({ start: '2026-12-31', times: ['00:15'], notify: [0, 30] });
	expect(texts(s, '2026-12-30T23:45')).toEqual(['💊 Від кліщів: завтра о 00:15.']);
});
test('overdue reminds for seven days, then keeps silent', () => {
	expect(['2027-01-02', '2027-01-03'].map((d) => texts(series({ start: '2026-12-26' }), `${d}T09:00`).length)).toEqual([1, 0]);
});
test('given, cancelled and moved events do not remind at the old time; a booked visit does', () => {
	expect(texts(series({ start: '2026-12-30', doses: [dose('2026-12-30')] }), '2026-12-30T09:00')).toEqual([]);
	const o = { keyDate: '2027-01-09', keyIdx: 0, cancelled: false, date: '2027-01-12', time: '10:00', title: 'Від сказу', booked: true };
	const s = vaccine({ overrides: [o] });
	expect([texts(s, '2026-12-29T10:00'), texts(s, '2027-01-08T09:00'), texts(s, '2027-01-11T10:00')]).toEqual([[], [], ['💉 Від сказу: завтра о 10:00.']]);
	expect(texts(vaccine({ overrides: [{ ...o, cancelled: true }] }), '2026-12-26T09:00')).toEqual([]);
});
test('givenText names the next date, or the next hour today, or nothing', () => {
	const s = series({ start: '2026-12-30', doses: [dose('2026-12-30')] });
	expect(givenText(s, findOccurrence(s, { seriesId: 1, keyDate: '2026-12-30', keyIdx: 0 })!, 'Юра', '2026-12-30')).toBe('💊 Від кліщів: дано, Юра. Наступна 30 січня 2027.');
	const c = series({ title: 'Антибіотик', start: '2026-12-30', times: ['08:00', '20:00'], rec: null, doses: [dose('2026-12-30')] });
	const k = (keyIdx: number) => findOccurrence(c, { seriesId: 1, keyDate: '2026-12-30', keyIdx })!;
	expect(givenText(c, k(0), 'Юра', '2026-12-30')).toBe('💊 Антибіотик: дано, Юра. Наступна сьогодні о 20:00.');
	expect(givenText(c, k(1), 'Юра', '2026-12-30')).toBe('💊 Антибіотик: дано, Юра.');
});

// scheduler.db.test.ts
test('a health reminder goes out once', async () => {
	await createSeries({ kind: 'pill', title: 'Від кліщів', note: '', start: '2026-12-30', times: [], rec: null, notify: [0] }, k('2026-12-29T12:00'));
	expect([await healthTick(k('2026-12-30T08:59')), await healthTick(k('2026-12-30T09:00')), await healthTick(k('2026-12-30T09:01'))]).toEqual([0, 1, 0]);
	expect(vi.mocked(sendSlack).mock.calls).toEqual([['💊 Від кліщів: сьогодні.']]);
});
test('after downtime an old reminder is skipped', async () => {
	await createSeries({ kind: 'pill', title: 'Від кліщів', note: '', start: '2026-12-30', times: [], rec: null, notify: [0] }, k('2026-12-29T12:00'));
	expect(await healthTick(k('2026-12-30T14:00'))).toBe(0);
});
```

- [ ] **Step 2: `npm run test:unit` і `npm run test:db` — нові падають.**
- [ ] **Step 3: Реалізувати `reminders.ts` і `healthTick`** (спершу `markHealthReminder`, потім `sendSlack`). У `startScheduler` викликати `reminderTick` і `healthTick` в окремих `try/catch`, щоб збій одного не зупиняв другий.
- [ ] **Step 4: Обидва набори тестів і `npm run check` зелені.**
- [ ] **Step 5: Коміт** `feat: health reminders in slack`.

---

### Task 6: Дії й сторінка на сервері

**Уточнення після Task 1–5 (діють замість тексту нижче, де розходяться):**
- `EventView.form = openedForm(s, o)`; `EventView` має ще `ownTime: string | null` (o.time) і `firstDay: boolean` (o — перша видима подія серії).
- `healthEdit`: `parseSeries(raw, openedForm(s, o))`, де серія прочитана з бази всередині тієї самої зміни; `scope 'this'` без `thisAllowed` → 400. Функції `editSeries`, `deleteFrom`, `bookVisit`, `shiftNext` отримують `now: LocalNow`.
- Ключ перевіряти до будь-якого пошуку: `seriesId` — ціле 1…2147483647, `keyDate` — `isDate`, `keyIdx` — 0…3. `findOccurrence` з хибною датою не завершується.
- Найближчі дати брати з `occurrences`, не з `Series.start`.

**Files:**
- Create: `src/lib/server/health/actions.ts`, `src/routes/health/+page.server.ts`
- Modify: `src/routes/+page.server.ts`
- Test: `src/routes/health/page.server.db.test.ts`, `src/routes/page.server.db.test.ts` (доповнити)

**Interfaces:**
- Consumes: Task 2–5.
- Produces:

```ts
/** Усе, що потрібно шторці події й формі. */
export type EventView = {
	key: Key; occurrence: Occurrence; status: Status; rule: string; repeats: boolean;
	/** Значення форми: start — дата цієї події; times з урахуванням перенесення. */
	form: SeriesInput; last: Dose | null;
};
export function toEventView(s: Series, o: Occurrence, now: LocalNow): EventView;
export const healthActions: Actions; // розгортаються в actions обох сторінок
```

| дія | поля | успіх |
| --- | --- | --- |
| `healthGive` | ключ, `givenDate`, `note` | `{ ok, undoId, shift: { planned, shifted } \| null }` |
| `healthUngive` | ключ | `{ ok, undoId }` |
| `healthShift` | ключ щойно даної події | `{ ok, undoId }` |
| `healthBook` | ключ, `date`, `time` (може бути порожнім) | `{ ok, undoId }` |
| `healthCreate` | `series` (JSON) | `{ ok, undoId }` |
| `healthEdit` | ключ, `series`, `scope` | `{ ok, undoId }` |
| `healthDelete` | ключ, `scope` | `{ ok, undoId }` |
| `healthUndo` | `undoId` | `{ ok }` |

Ключ — поля `seriesId`, `keyDate`, `keyIdx`. Помилки (`fail`): хибні поля — 400 «Невірні дані події.» або текст `parseSeries`; події чи серії вже немає, `undo` відмовлено — 409 «Графік змінився. Перевірте список.»; подвійний запис — 409 «Вже дано: {ім'я}, {HH:MM}»; `givenDate` пізніше за сьогодні чи візит раніше за сьогодні — 400 «Невірна дата.» `healthShift` бере день із запису в базі, а не з форми.

`load` сторінки `/health`: `{ today, month, title, prev, next, agenda, events }`, де `month` — з `?month=YYYY-MM` (хибний → `null`), `title` — «Грудень 2026», `prev`/`next` — `YYYY-MM`, `events: Record<'{seriesId}/{keyDate}/{keyIdx}', EventView>` для всіх рядків `agenda`. `load` головної додає `health: { chip: Chip | null, event: EventView | null, today: string }`.

- [ ] **Step 1: Написати тести, що падають** (час зафіксувати: `vi.setSystemTime(k('2026-12-30T09:00'))` з `vi.useFakeTimers({ toFake: ['Date'] })`; `sendSlack` замокати)

```ts
const F = { kind: 'pill', title: 'Від кліщів', note: '', start: '2026-12-26', times: [], rec: { freq: 'month', n: 1, weekdays: [], mode: 'date', end: { type: 'never' } }, notify: [0] };
const KEY = { seriesId: '1', keyDate: '2026-12-26', keyIdx: '0' };
const CHANGED = { status: 409, data: { message: 'Графік змінився. Перевірте список.' } };
const create = (f: object = F) => actions.healthCreate(event(user, { series: JSON.stringify(f) }));

test('an empty page', async () => {
	expect(await load(event(user))).toMatchObject({ today: '2026-12-30', month: null, title: 'Грудень 2026', prev: '2026-11', next: '2027-01', agenda: { pinned: [], days: [] }, events: {} });
});
test('every row has its event view; a bad month is ignored', async () => {
	await create();
	for (const q of ['', '?month=2026-12', '?month=2026-13', '?month=x']) {
		const d = (await load(event(user, {}, q))) as Data;
		for (const r of [...d.agenda.pinned, ...d.agenda.days.flatMap((x) => x.rows)]) expect(d.events[`${r.o.seriesId}/${r.o.keyDate}/${r.o.keyIdx}`]).toBeDefined();
	}
});
test('give: saved, one Slack message, shift offered, shift applied', async () => {
	await create();
	const r = await actions.healthGive(event(user, { ...KEY, givenDate: '2026-12-30', note: '' }));
	expect(r).toMatchObject({ ok: true, shift: { planned: '2027-01-26', shifted: '2027-01-30' } });
	expect(sendSlack).toHaveBeenCalledExactlyOnceWith('💊 Від кліщів: дано, Юрій. Наступна 26 січня 2027.');
	expect(await actions.healthShift(event(user, KEY))).toMatchObject({ ok: true });
	expect((await listSeries()).map((s) => s.start)).toEqual(['2026-12-26', '2027-01-30']);
});
test('the second person is told who gave it and Slack stays quiet', async () => {
	await create();
	await actions.healthGive(event(user, { ...KEY, givenDate: '2026-12-30', note: '' }));
	expect(await actions.healthGive(event(other, { ...KEY, givenDate: '2026-12-30', note: '' }))).toMatchObject({ status: 409, data: { message: 'Вже дано: Юрій, 09:00' } });
	expect(sendSlack).toHaveBeenCalledTimes(1);
});
test('a stale key changes nothing', async () => {
	await create();
	const before = await listSeries(), stale = { ...KEY, keyDate: '2026-12-27' };
	expect(await actions.healthGive(event(user, { ...stale, givenDate: '2026-12-30', note: '' }))).toMatchObject(CHANGED);
	expect(await actions.healthEdit(event(user, { ...stale, scope: 'all', series: JSON.stringify(F) }))).toMatchObject(CHANGED);
	expect(await actions.healthDelete(event(user, { ...stale, scope: 'all' }))).toMatchObject(CHANGED);
	expect(await actions.healthUndo(event(user, { undoId: 'nope' }))).toMatchObject(CHANGED);
	expect(await listSeries()).toEqual(before);
});
test.each([{ seriesId: 'x' }, { seriesId: '99999999999' }, { keyDate: '2026-02-30' }, { keyIdx: '4' }, { givenDate: '2026-12-31' }, { givenDate: '' }, { note: 'х'.repeat(301) }])('give rejects %o', async (p) => {
	await create();
	expect(await actions.healthGive(event(user, { ...KEY, givenDate: '2026-12-30', note: '', ...p }))).toMatchObject({ status: 400 });
	expect((await listSeries())[0].doses).toEqual([]);
});
test('garbage series and scope are 400', async () => {
	expect(await create({ ...F, title: '' })).toMatchObject({ status: 400, data: { message: 'Впишіть назву.' } });
	expect(await actions.healthCreate(event(user, { series: '{' }))).toMatchObject({ status: 400 });
	await create();
	expect(await actions.healthDelete(event(user, { ...KEY, scope: 'some' }))).toMatchObject({ status: 400 });
	expect(await actions.healthEdit(event(user, { ...KEY, scope: 'this', series: JSON.stringify({ ...F, rec: null }) }))).toMatchObject({ status: 400 });
	expect(await listSeries()).toHaveLength(1);
});
test('undo puts a deleted series back', async () => {
	await create();
	const r = (await actions.healthDelete(event(user, { ...KEY, scope: 'all' }))) as { undoId: string };
	expect(await actions.healthUndo(event(user, { undoId: r.undoId }))).toEqual({ ok: true });
	expect(await listSeries()).toHaveLength(1);
});

// page.server.db.test.ts (головна)
test('home carries the health chip and its event', async () => {
	expect(((await load(event(user))) as Home).health).toMatchObject({ chip: null, event: null });
});
```

- [ ] **Step 2: `npm run test:db` — нові падають.**
- [ ] **Step 3: Реалізувати `actions.ts`, `load`, додати `...healthActions` і `health` на головну.** Slack після запису не затримує відповідь: як у дії `walk`.
- [ ] **Step 4: `npm test` і `npm run check` зелені.**
- [ ] **Step 5: Коміт** `feat: health server page and actions`.

---

### Task 7: Екран «Здоров'я»

**Уточнення після Task 3 (діють замість тексту нижче, де розходяться):**
- «Лише ця подія» показувати, коли `thisAllowed(series, o, f)`; компонент має серію лише як `EventView`, тож умову рахувати з `form` (`movedRec`, `sameRule`, решта полів і чужі години без змін) чистою функцією у `form.ts` з тестом.
- Видалення: «Усі події» і видалення неповторюваної події знищують записи «дано» — шторка попереджає. «Ця й усі наступні» записів не видаляє.
- `movedRec` міняє й один із кількох днів тижня.

**Files:**
- Create: `src/routes/health/+page.svelte`, `src/lib/components/HealthRow.svelte`, `src/lib/components/HealthSheets.svelte`, `src/lib/components/HealthForm.svelte`, `src/lib/health/form.ts`
- Test: `src/lib/health/form.test.ts`

**Interfaces:**
- Consumes: `load` і дії Task 6; `Sheet.svelte`; Task 1 `NOTIFY`, `ruleKept`, `movedRec` із Task 3.
- Produces:

```ts
// form.ts
export type Preset = 'none' | 'day' | 'week' | 'month-date' | 'month-nth' | 'month-last' | 'year' | 'custom';
export function blankForm(kind: Kind, today: string): SeriesInput; // pill: щомісяця, [0]; vaccine: щороку, [1440, 20160]
export function presetOf(f: SeriesInput): Preset;
export function applyPreset(f: SeriesInput, p: Exclude<Preset, 'custom'>): SeriesInput;
/** Нова дата; правило йде за нею через movedRec. */
export function setStart(f: SeriesInput, start: string): SeriesInput;
/** Без годин сповіщення 30 і 60 хв стають 0, без повторів. */
export function setTimes(f: SeriesInput, times: string[]): SeriesInput;
```

- `HealthRow.svelte`: пропси `row: Row`, `onopen()`, `ongive()`. Кружечок лише для `due` і `late`.
- `HealthSheets.svelte`: `let { target = $bindable(null), today, ondone }`; `target: { mode: 'event' | 'give'; event: EventView } | { mode: 'new' } | null`. Містить усі шторки прототипу `sheets`, крім `menu`: `item`, `rec`, `shift`, `book`, `scope`, `form`. `ondone(text: string, undoId: string | null)`.

- [ ] **Step 1: Написати тести, що падають**

```ts
test('blank forms', () => {
	expect(blankForm('pill', '2026-12-30')).toMatchObject({ start: '2026-12-30', times: [], notify: [0], rec: { freq: 'month', n: 1, mode: 'date' } });
	expect(blankForm('vaccine', '2026-12-30')).toMatchObject({ notify: [1440, 20160], rec: { freq: 'year' } });
});
test.each(['none', 'day', 'week', 'month-date', 'month-last', 'year'] as const)('preset %s round-trips', (p) => { expect(presetOf(applyPreset(blankForm('pill', '2026-12-30'), p))).toBe(p); });
test('anything beyond a preset is custom', () => {
	const f = blankForm('pill', '2026-12-30');
	expect(presetOf({ ...f, rec: { ...f.rec!, n: 2 } })).toBe('custom');
	expect(presetOf({ ...f, rec: { ...f.rec!, end: { type: 'count', count: 7 } } })).toBe('custom');
});
test('setStart follows the weekday and drops an impossible month mode', () => {
	expect(setStart(applyPreset(blankForm('pill', '2026-12-30'), 'week'), '2026-12-31').rec!.weekdays).toEqual([3]);
	expect(setStart(applyPreset(blankForm('pill', '2026-12-30'), 'month-last'), '2027-01-05').rec!.mode).toBe('date');
});
test('setTimes without hours merges short notices', () => { expect(setTimes({ ...blankForm('pill', '2026-12-30'), times: ['08:00'], notify: [0, 30, 1440] }, []).notify).toEqual([0, 1440]); });
```

- [ ] **Step 2: `npm run test:unit` — падають; реалізувати `form.ts`; зелені.**
- [ ] **Step 3: `HealthForm.svelte`** за `sheets.form` прототипу: поля, `custom`-панель, сповіщення, чотири найближчі дати через `seriesDates`. Зміна виду в новій події бере заготовку `blankForm` цього виду, зберігаючи назву, дату й години. Стан тримає компонент; на сервер іде приховане поле `series` з JSON. Помилка сервера показується над кнопкою (`role="alert"`), введене лишається.
- [ ] **Step 4: `HealthSheets.svelte`** за рештою `sheets`:
  - дії за станом — зі специфікації, «Шторка події»; подія `orphan` не має «Змінити» й «Видалити», правило замінено на «за попереднім графіком»;
  - «Лише ця подія» немає, якщо `!ruleKept`; для `repeats: false` вибору немає;
  - варіанти зсуву: «За графіком: {planned}» і «Відлічити від {givenDate}: {shifted}»;
  - `rec` попереджає для `plan`, якщо `last` є;
  - поки запит іде, кнопки неактивні; 409 показує текст і викликає `invalidateAll()`.
- [ ] **Step 5: `+page.svelte`** за `health()` і `agenda()` прототипу: стрілки — посилання `?month=` (`aria-label` «Попередній місяць», «Наступний місяць»), свайп понад 60px робить `goto`; `pinned`, дні, назва місяця, коли він змінюється; порожній стан; кругла «+» 64px (`aria-label` «Додати таблетку чи вакцину»), прихована, поки відкрита шторка. Кружечок таблетки одразу надсилає `healthGive` на сьогодні; для вакцини відкриває `target.mode 'give'`. Сповіщення вгорі, як на головній, з кнопкою «Скасувати» 7 с. Дані оновлюються раз на 30 с і при поверненні на вкладку через `refreshWhenReachable`, крім часу, коли відкрита шторка. Заголовок сторінки «Здоров’я · Рутік». В `onMount` записати `localStorage['rutik:health-seen'] = '1'` у `try/catch`, як у `src/routes/alone/+page.svelte`.
- [ ] **Step 6: `npm test` і `npm run check` зелені, `npm run build` проходить.**
- [ ] **Step 7: Коміт** `feat: health page`.

---

### Task 8: Головна, меню, дизайн-система

**Files:**
- Modify: `src/lib/walks/schedule.ts`, `src/lib/walks/schedule.test.ts`, `src/routes/page.server.db.test.ts`, `src/routes/+page.svelte`, `src/lib/components/ProfileMenu.svelte`, `docs/design-system/README.md`, `README.md`

**Interfaces:**
- Consumes: `data.health` (Task 6), `HealthSheets` (Task 7).
- Produces: `turnOf(...)` повертає `{ name: string | null; mine: boolean; when: string }`, ніколи не `null`; `name: null` — черга нічия.

- [ ] **Step 1: Змінити тести, що падають**

```ts
// schedule.test.ts, замість toBeNull()
expect(turnOf([], people, 1, { slot: 0, dogDate: '2026-12-14' }, '2026-12-13')).toEqual({ name: null, mine: false, when: 'Завтра, ранок' });
// page.server.db.test.ts, 'empty schedule'
expect(data.turn).toMatchObject({ name: null, mine: false });
```

- [ ] **Step 2: Запустити — падають; змінити `turnOf` і `load`; зелені.**
- [ ] **Step 3: Рядок черги** стає `<a href="/schedule">` з підписом «Графік» праворуч (`label`, `leaf`, підкреслений); для `name: null` — «Черга не призначена» без кружечка людини. Висота рядка не змінюється, довге ім'я обрізається.
- [ ] **Step 4: Позначка** в рядку «Сьогодні N з 3» за `chip()` прототипу: видима висота 36px, зона дотику 48px через `::before`, одна лінія з трьома крапками. `key: null` — посилання на `/health`; інакше кнопка відкриває `HealthSheets` із `data.health.event`. Тост головної отримує «Скасувати», коли є `undoId`. Поки шторка відкрита, 30-секундне оновлення пропускається, як для `editing`.
- [ ] **Step 5: `ProfileMenu.svelte`:** «Графік» прибрати, першим пунктом поставити «Здоров’я» на `/health`. Позначка «нове» (`.new-tag`) біля нього, поки немає `rutik:health-seen`; у «Сам удома» лишається своя, за `rutik:alone-seen`. Кільце, крапка й «, є нове» в `aria-label` аватара — якщо не переглянуто хоч один розділ.
- [ ] **Step 6: Документація.** Дизайн-система: 💊 «таблетка» і 💉 «вакцина» у «Значки» (їх стає п'ять), позначка головної, картка події, кругла «+», рядок черги як кнопка, оновлений перелік пунктів меню, позначка «нове». README: рядок про розділ «Здоров'я» і що `QUIET_HOURS` його не стосується.
- [ ] **Step 7: `npm test`, `npm run check`, `npm run build` зелені.**
- [ ] **Step 8: Коміт** `feat: health chip on the home page, schedule entry moved from the menu`.

---

## Після всіх завдань (робить ведучий, не субагент)

1. Підняти застосунок на чернетковій базі з двома акаунтами й підставним Slack (не справжнім каналом). Завести місячну таблетку, прострочену на 4 дні, курс двічі на день і вакцину через 10 днів.
2. Скриншоти при 360×660, 390×844 і 430×932: головна в найвищому стані (позначка «вдома», перемикач увімкнено, позначка здоров'я), `/health`, форма з чотирма годинами й `custom`-панеллю, кожна шторка. На 430×932 головна не прокручується; ніде немає горизонтальної прокрутки.
3. Перевірити позначку «нове»: видна на аватарі й у меню, зникає після відкриття `/health`, не чіпає позначку «Сам удома». Пройти кліками: записати → зсунути → скасувати; змінити «Ця й усі наступні»; двома сесіями записати ту саму подію.
4. Виправити знайдене, прогнати `npm test`, `npm run check`, `npm run build`.

## Розгортання (лише за словом власника)

`git push origin main`, потім `./scripts/deploy.sh`. Міграція створить порожні таблиці; графік власники вносять самі в «Здоров'ї». Перше нагадування піде в справжній канал Slack.
