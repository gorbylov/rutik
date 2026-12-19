# Графік прогулянок: план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** У застосунку є тижневий графік «хто веде Рут» (7 днів × ранок, обід, вечір), який редагується з меню; головна й нагадування в Slack показують, чия наступна прогулянка.

**Architecture:** Чисті функції графіка (день тижня, розбір клітинки, «чия черга») живуть у `src/lib/walks/schedule.ts` і тестуються без бази. Нова таблиця `walk_schedule` з репозиторієм у `src/lib/server/schedule/repo.ts`. Сторінка `/schedule` з однією form action `set`. Головна бере слот і дату наступної прогулянки з наявного прогнозу `nextWalk` і лише додає до них власника клітинки.

**Tech Stack:** SvelteKit 3 (Svelte 5 runes), TypeScript, PostgreSQL 16 + Drizzle, Vitest. Нових залежностей немає.

**Spec:** `docs/superpowers/specs/2026-12-19-walk-schedule-design.md`. Прототип, який схвалив власник: `docs/prototype/schedule.html` (відкривається файлом у браузері) — взірець розмітки, стилів і текстів нових елементів.

## Global Constraints

- Тест спершу: кожен тест має впасти до реалізації. Команди: `npm run test:unit`, `npm run test:db` (потрібна база: `docker start rutik-db-1`), `npm run check` (0 помилок, 0 попереджень).
- Нових npm-залежностей не додавати. Середовища для тестів розмітки немає: `.svelte`-файли перевіряє лише `npm run check` і ручний перегляд.
- Слоти ті самі, що в прогнозі: `Slot` 0 ранок, 1 обід, 2 вечір (`src/lib/walks/types.ts`). День тижня: 0 понеділок … 6 неділя, рахується від дати «собачого дня» (`dogDate`), а не від календарної доби.
- Прогноз (`src/lib/walks/forecast.ts`), правила нагадувань і запис прогулянок не міняються: графік лише читає `nextWalk(...).slot` і `.dogDate`.
- Нічия клітинка — законний стан: ніде не падати, просто не показувати чергу.
- Тексти українською, дослівно з цього плану й прототипу. Імена людей — `users.display_name` як є, без відмінювання.
- У компонентах лише токени з `docs/design-system/tokens.css` і класи з `src/app.css`; hex-кольорів немає. Жовта кнопка `.btn-primary` на екрані щонайбільше одна; на `/schedule` її немає.
- У файлах `src/routes` імпорти через `#lib/...` з розширенням `.ts`; усередині `src/lib` — відносні без розширення, як у сусідніх файлах. Коментарі в коді українською, короткі.
- Фрагменти тестів показують назви й перевірки; імпорти, `beforeEach` і допоміжні функції бери з сусідніх тестів тієї ж теки (`test/db.ts`: `resetDb`, `addUser`; `test/event.ts`: `event`; `src/lib/walks/testkit.ts`: `S`, `k`, `w`, `history`).
- Коміти закінчуються рядком `Co-Authored-By:` з назвою моделі, яка писала код. Не пушити.

## Review Focus

- На `?/set` приходить сміття (день 7, слот 3, дріб, порожньо, невідома людина): відповідь 400 «Невірна клітинка.», таблиця не змінюється. Тести в Task 1 і Task 3.
- Порожній графік або нічия клітинка: головна віддає `turn: null` і комірки без імені, нагадування йде зі старим текстом. Тести в Task 4 і Task 5.
- Межа тижня й «собачий день»: після недільного вечора наступна клітинка — понеділок, ранок; день тижня береться з `dogDate` наступної прогулянки. Тест у Task 1.
- Подвійний тап і одночасний тап двох людей по одній клітинці: лишається один рядок із останнім значенням, бо надсилається цільова людина, а не «перемкни». Тест у Task 2.
- Акаунт видалено або в системі одна людина: клітинки зникають каскадом; тап призначає клітинку єдиній людині. Тести в Task 1 і Task 2.

---

### Task 1: Чисті функції графіка

**Files:**
- Create: `src/lib/walks/schedule.ts`
- Test: `src/lib/walks/schedule.test.ts`

**Interfaces:**
- Consumes: `Slot` з `./types`.
- Produces:

```ts
export type Person = { id: number; name: string };
export type ScheduleCell = { weekday: number; slot: Slot; userId: number };
export const DAY_SHORT: readonly string[]; // ['пн','вт','ср','чт','пт','сб','нд']
export const DAY_FULL: readonly string[];  // ['понеділок','вівторок','середа','четвер','п’ятниця','субота','неділя']
export const SLOT_LABELS: readonly string[]; // ['ранок','обід','вечір']
/** 'YYYY-MM-DD' → 0 понеділок … 6 неділя. */
export function weekdayOf(date: string): number;
/** Поля форми → клітинка; null, якщо день не ціле 0–6, слот не ціле 0–2 або людина не ціле ≥ 1. */
export function parseCell(weekday: unknown, slot: unknown, userId: unknown): ScheduleCell | null;
/** Кому передати клітинку: наступна людина за списком по колу; для нічиєї чи невідомої — перша; null для порожнього списку. */
export function nextPerson(people: Person[], currentId: number | null): Person | null;
/** Власник клітинки очима того, хто дивиться; null, якщо клітинка нічия або людини немає у списку. */
export function whoOf(cells: ScheduleCell[], people: Person[], meId: number, weekday: number, slot: Slot): { name: string; mine: boolean } | null;
/** Чия наступна прогулянка. when: 'Ранок' | 'Обід' | 'Вечір', а якщо next.dogDate не сьогодні — 'Завтра, ранок' тощо. */
export function turnOf(
	cells: ScheduleCell[], people: Person[], meId: number,
	next: { slot: Slot; dogDate: string }, today: string
): { name: string; mine: boolean; when: string } | null;
/** Скільки клітинок у кожної людини зі списку (нуль теж), у порядку списку. */
export function weekTotals(cells: ScheduleCell[], people: Person[]): { id: number; name: string; count: number }[];
```

- [ ] **Step 1: Написати тести, що падають**

```ts
const people = [{ id: 1, name: 'Юра' }, { id: 3, name: 'Світлана' }];
// Графік із картинки власника: [слот][день], значення — id.
const PLAN = [[3, 1, 1, 1, 3, 3, 3], [3, 3, 3, 3, 3, 3, 1], [1, 3, 3, 3, 1, 3, 1]];
const cells = PLAN.flatMap((row, slot) => row.map((userId, weekday) => ({ weekday, slot: slot as Slot, userId })));

test('weekdayOf counts from Monday', () => {
	expect(weekdayOf('2026-12-14')).toBe(0);
	expect(weekdayOf('2026-12-11')).toBe(4);
	expect(weekdayOf('2026-12-20')).toBe(6);
});
test('parseCell accepts form strings and rejects garbage', () => {
	expect(parseCell('6', '2', '3')).toEqual({ weekday: 6, slot: 2, userId: 3 });
	expect(parseCell('0', '0', '1')).toEqual({ weekday: 0, slot: 0, userId: 1 });
	for (const bad of [['7', '0', '1'], ['-1', '0', '1'], ['1.5', '0', '1'], ['', '0', '1'], [null, '0', '1'], ['abc', '0', '1'],
		['0', '3', '1'], ['0', '', '1'], ['0', '0', '0'], ['0', '0', '-2'], ['0', '0', 'x'], ['0', '0', null]]) {
		expect(parseCell(bad[0], bad[1], bad[2])).toBeNull();
	}
});
test('nextPerson cycles through people', () => {
	expect(nextPerson(people, 1)).toEqual(people[1]);
	expect(nextPerson(people, 3)).toEqual(people[0]);
	expect(nextPerson(people, null)).toEqual(people[0]);
	expect(nextPerson(people, 99)).toEqual(people[0]);
	expect(nextPerson([people[0]], 1)).toEqual(people[0]);
	expect(nextPerson([], null)).toBeNull();
});
test('whoOf names the owner and marks my cells', () => {
	expect(whoOf(cells, people, 1, 1, 0)).toEqual({ name: 'Юра', mine: true });
	expect(whoOf(cells, people, 3, 1, 0)).toEqual({ name: 'Юра', mine: false });
	expect(whoOf([], people, 1, 1, 0)).toBeNull();
	expect(whoOf([{ weekday: 1, slot: 0, userId: 99 }], people, 1, 1, 0)).toBeNull();
});
test('turnOf: today, tomorrow and the week boundary', () => {
	// П'ятниця 2026-12-11, наступна — обід.
	expect(turnOf(cells, people, 1, { slot: 1, dogDate: '2026-12-11' }, '2026-12-11')).toEqual({ name: 'Світлана', mine: false, when: 'Обід' });
	expect(turnOf(cells, people, 1, { slot: 2, dogDate: '2026-12-11' }, '2026-12-11')).toEqual({ name: 'Юра', mine: true, when: 'Вечір' });
	// Неділя 2026-12-13, усе зроблено: наступна — ранок понеділка.
	expect(turnOf(cells, people, 3, { slot: 0, dogDate: '2026-12-14' }, '2026-12-13')).toEqual({ name: 'Світлана', mine: true, when: 'Завтра, ранок' });
	expect(turnOf([], people, 1, { slot: 0, dogDate: '2026-12-14' }, '2026-12-13')).toBeNull();
});
test('weekTotals counts every listed person', () => {
	expect(weekTotals(cells, people)).toEqual([{ id: 1, name: 'Юра', count: 7 }, { id: 3, name: 'Світлана', count: 14 }]);
	expect(weekTotals([], people).map((t) => t.count)).toEqual([0, 0]);
});
```

- [ ] **Step 2: Запустити `npx vitest run src/lib/walks/schedule.test.ts`** — FAIL: модуля немає.
- [ ] **Step 3: Реалізувати `src/lib/walks/schedule.ts`** за сигнатурами вище. `weekdayOf` рахує через `Date.UTC` (без часових поясів): `(getUTCDay() + 6) % 7`. `parseCell` приймає лише рядки, що точно є десятковим цілим (`/^\d+$/`).
- [ ] **Step 4: Запустити той самий тест** — PASS; `npm run check` — 0 помилок.
- [ ] **Step 5: Commit** `feat: walk schedule rules`

---

### Task 2: Таблиця `walk_schedule` і репозиторій

**Files:**
- Modify: `src/lib/server/db/schema.ts` (нова таблиця наприкінці)
- Create: `drizzle/0003_*.sql` та оновлені `drizzle/meta/*` (команда `npx drizzle-kit generate`, база не потрібна)
- Modify: `test/db.ts` (додати `walk_schedule` у `TRUNCATE`)
- Create: `src/lib/server/schedule/repo.ts`
- Test: `src/lib/server/schedule/repo.db.test.ts`

**Interfaces:**
- Consumes: `Person`, `ScheduleCell` з Task 1.
- Produces:

```ts
// schema.ts
export const walkSchedule = pgTable('walk_schedule', {
	weekday: smallint('weekday').notNull(),
	slot: smallint('slot').notNull(),
	userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' })
}, (t) => [
	primaryKey({ columns: [t.weekday, t.slot] }),
	check('walk_schedule_weekday_range', sql`${t.weekday} between 0 and 6`),
	check('walk_schedule_slot_range', sql`${t.slot} between 0 and 2`)
]);

// repo.ts
/** Усі акаунти за зростанням id; name — display_name. */
export async function people(): Promise<Person[]>;
/** Призначені клітинки; нічиїх у списку немає. */
export async function scheduleCells(): Promise<ScheduleCell[]>;
/** Призначає клітинку людині (створює або замінює). false, якщо такої людини немає; тоді нічого не змінюється. */
export async function setScheduleCell(cell: ScheduleCell): Promise<boolean>;
/** Власник клітинки або null. */
export async function scheduleOwner(weekday: number, slot: Slot): Promise<Person | null>;
```

- [ ] **Step 1: Написати тести, що падають** (два акаунти в `beforeEach`: `yuriy`, `svitlana` — їхні id)

```ts
test('empty schedule: no cells, people listed by id', async () => {
	expect(await scheduleCells()).toEqual([]);
	expect(await people()).toEqual([{ id: yuriy, name: 'Юра' }, { id: svitlana, name: 'Світлана' }]);
	expect(await scheduleOwner(0, 0)).toBeNull();
});
test('setScheduleCell creates, then replaces the same cell', async () => {
	expect(await setScheduleCell({ weekday: 1, slot: 0, userId: yuriy })).toBe(true);
	expect(await setScheduleCell({ weekday: 1, slot: 0, userId: svitlana })).toBe(true);
	expect(await scheduleCells()).toEqual([{ weekday: 1, slot: 0, userId: svitlana }]);
	expect(await scheduleOwner(1, 0)).toEqual({ id: svitlana, name: 'Світлана' });
});
test('unknown person changes nothing', async () => {
	await setScheduleCell({ weekday: 1, slot: 0, userId: yuriy });
	expect(await setScheduleCell({ weekday: 1, slot: 0, userId: 9999 })).toBe(false);
	expect(await scheduleCells()).toEqual([{ weekday: 1, slot: 0, userId: yuriy }]);
});
test('ten simultaneous taps on one cell leave one row', async () => {
	await Promise.all(Array.from({ length: 10 }, (_, i) => setScheduleCell({ weekday: 6, slot: 2, userId: i % 2 ? yuriy : svitlana })));
	const cells = await scheduleCells();
	expect(cells).toHaveLength(1);
	expect([yuriy, svitlana]).toContain(cells[0].userId);
});
test('deleting a person frees their cells', async () => {
	await setScheduleCell({ weekday: 0, slot: 0, userId: yuriy });
	await setScheduleCell({ weekday: 0, slot: 1, userId: svitlana });
	await db.delete(users).where(eq(users.id, yuriy));
	expect(await scheduleCells()).toEqual([{ weekday: 0, slot: 1, userId: svitlana }]);
});
```

- [ ] **Step 2: Запустити `npx vitest run --no-file-parallelism src/lib/server/schedule/repo.db.test.ts`** — FAIL: модуля немає.
- [ ] **Step 3: Додати таблицю в `schema.ts`, згенерувати міграцію `npx drizzle-kit generate`, додати `walk_schedule` у `TRUNCATE` в `test/db.ts`.** Міграція має створювати лише `walk_schedule`.
- [ ] **Step 4: Реалізувати `repo.ts`.** `scheduleCells` сортує за `weekday`, `slot`. `setScheduleCell`: одним запитом `insert … on conflict (weekday, slot) do update`; відсутню людину ловити за порушенням зовнішнього ключа (код PostgreSQL `23503`; Drizzle може загорнути помилку, тоді код лежить у `cause`) і повертати `false`, інші помилки кидати далі. Заголовний коментар файлу — як у `src/lib/server/game/repo.ts`.
- [ ] **Step 5: Запустити `npm run test:db` і `npm run test:unit` повністю** — PASS; `npm run check` — 0 помилок.
- [ ] **Step 6: Commit** `feat: walk schedule table and repo` (разом зі згенерованими файлами `drizzle/`)

---

### Task 3: Екран «Графік» і пункт меню

**Files:**
- Create: `src/routes/schedule/+page.server.ts`
- Test: `src/routes/schedule/page.server.db.test.ts`
- Create: `src/routes/schedule/+page.svelte`
- Create: `src/lib/components/PersonBadge.svelte`
- Modify: `src/lib/components/ProfileMenu.svelte` (пункт «Графік» над «Історія»; оновити коментар у першому рядку)
- Modify: `src/hooks.server.db.test.ts` (у список «без сесії → /login» додати `['/schedule', 'GET']` і `['/schedule?/set', 'POST']`)

**Interfaces:**
- Consumes: Task 1 (`parseCell`, `nextPerson`, `weekdayOf`, `weekTotals`, `DAY_SHORT`, `DAY_FULL`, `SLOT_LABELS`), Task 2 (`people`, `scheduleCells`, `setScheduleCell`); наявні `recentWalks(now, s)` з `#lib/server/walks/repo.ts`, `nextWalk` з `#lib/walks/forecast.ts`, `dogDate` з `#lib/walks/time.ts`, `config.settings`.
- Produces:

```ts
// +page.server.ts
load(): Promise<{
	people: Person[]; cells: ScheduleCell[];
	today: number;                              // день тижня сьогоднішнього «собачого дня»
	next: { weekday: number; slot: Slot };      // клітинка наступної прогулянки
}>
actions.set: поля форми weekday, slot, userId
	→ { ok: true, weekday, slot, userId }
	→ fail(400, { message: 'Невірна клітинка.' })   // parseCell дав null або setScheduleCell дав false

// PersonBadge.svelte: кружечок з першою літерою імені (у верхньому регістрі)
props { name: string; mine: boolean; size?: 'mini' | 'full' }   // full 40px (типово), mini 18px
```

- [ ] **Step 1: Написати тести, що падають** (два акаунти; `user` — `SessionUser` першого)

```ts
test('load on an empty schedule', async () => {
	const data = await load(event(user));
	expect(data).toMatchObject({ cells: [], people: [{ id: yuriy, name: 'Юра' }, { id: svitlana, name: 'Світлана' }] });
	expect(data.today).toBeGreaterThanOrEqual(0);
	expect(data.today).toBeLessThanOrEqual(6);
	expect([0, 1, 2]).toContain(data.next.slot);
});
test('set assigns a cell and load returns it', async () => {
	expect(await actions.set(event(user, { weekday: '6', slot: '2', userId: String(svitlana) }))).toEqual({ ok: true, weekday: 6, slot: 2, userId: svitlana });
	expect((await load(event(user))).cells).toEqual([{ weekday: 6, slot: 2, userId: svitlana }]);
});
test.each([
	{ weekday: '7', slot: '0' }, { weekday: '0', slot: '3' }, { weekday: '1.5', slot: '0' }, { weekday: '', slot: '0' }, { slot: '0' }, { weekday: '0' }
])('set rejects %o', async (fields) => {
	const r = await actions.set(event(user, { userId: String(yuriy), ...fields } as Record<string, string>));
	expect(r).toMatchObject({ status: 400, data: { message: 'Невірна клітинка.' } });
	expect(await scheduleCells()).toEqual([]);
});
test('set rejects an unknown person', async () => {
	expect(await actions.set(event(user, { weekday: '0', slot: '0', userId: '9999' }))).toMatchObject({ status: 400, data: { message: 'Невірна клітинка.' } });
	expect(await scheduleCells()).toEqual([]);
});
```

- [ ] **Step 2: Запустити `npx vitest run --no-file-parallelism src/routes/schedule`** — FAIL: модуля немає. Додати рядки в `src/hooks.server.db.test.ts`.
- [ ] **Step 3: Реалізувати `+page.server.ts`.** `today = weekdayOf(dogDate(now, s))`; `next` — з `nextWalk(await recentWalks(now, s), now, s)`: `{ weekday: weekdayOf(next.dogDate), slot: next.slot }`.
- [ ] **Step 4: Реалізувати `PersonBadge.svelte` і `+page.svelte`** за прототипом (`schedule()` у `docs/prototype/schedule.html` і стилі `.grid`, `.pick`, `.legend`, `.totals`, `.bar`, `.saved`, `.p0`, `.p1`, `.mini`):
  - `<svelte:head><title>Графік · Рутік</title></svelte:head>`; шапка як в `src/routes/history/+page.svelte`: `<h1 class="title">Графік</h1>` і `<a class="btn btn-small label" href="/">Назад</a>`.
  - Текст: «Хто веде Рут у кожну прогулянку. Торкніться клітинки, щоб передати її іншому. Графік повторюється щотижня.»
  - Таблиця 8 колонок: порожній кут, `DAY_SHORT` (сьогоднішній — темна плашка), три рядки з `SLOT_LABELS`. Клітинка — кнопка надсилання у власній `<form method="POST" action="?/set" use:enhance>` з трьома прихованими полями; `userId` — `nextPerson(people, поточний власник)`. У кнопці перша літера імені власника або «·» для нічиєї. `aria-label`: «{DAY_FULL}, {SLOT_LABELS}: {ім'я або „нічия“}. Змінити».
  - Колір: клітинка того, хто дивиться (`data.user.id` з кореневого layout) — темна (`--cone` / `--on-cone`), іншої людини — світла (`--surface`, рамка `--control-border`), нічия — пунктирна рамка без тла. Це відмінність від прототипу, названа в специфікації.
  - Клітинка `data.next` має рамку `outline: 3px solid var(--petal)`.
  - Легенда: `PersonBadge size="mini"` та ім'я для кожної людини; «жовта рамка: наступна прогулянка».
  - Підсумок: «На тиждень: {ім'я} {n}, {ім'я} {n}» з `weekTotals` і смужка часток (частки від 21).
  - Після успіху — рядок `role="status"`: «Збережено: {DAY_FULL}, {SLOT_LABELS}: {ім'я}»; після невдачі (400 або збій мережі) — «Не вдалося зберегти. Спробуйте ще раз.» кольором `--danger`. Без оптимістичного оновлення: клітинка міняється після відповіді сервера (`update()` в `enhance`). Поки запит іде, кнопки не надсилають повторно.
  - Якщо людей немає (`people` порожній) — замість таблиці `<p class="body muted">Ще немає жодного акаунта.</p>`.
- [ ] **Step 5: У `ProfileMenu.svelte` додати** `<a class="btn btn-block action" href="/schedule" onclick={() => (open = false)}>Графік</a>` перед «Історія».
- [ ] **Step 6: `npm run test:db`, `npm run test:unit`, `npm run check`** — усе зелене, 0 попереджень.
- [ ] **Step 7: Commit** `feat: schedule screen and menu entry`

---

### Task 4: Чия черга на головній

**Files:**
- Modify: `src/lib/walks/cells.ts`, `src/lib/walks/cells.test.ts`
- Modify: `src/lib/server/walks/view.ts`
- Modify: `src/routes/+page.server.ts`, `src/routes/page.server.db.test.ts`
- Modify: `src/lib/components/DayCells.svelte`, `src/routes/+page.svelte`

**Interfaces:**
- Consumes: Task 1 (`whoOf`, `turnOf`, `weekdayOf`), Task 2 (`people`, `scheduleCells`), Task 3 (`PersonBadge`).
- Produces:

```ts
// cells.ts: очікувана комірка знає свій слот
export type DayCell = { kind: 'walk'; walk: Walk } | { kind: 'expected'; at: Date; slot: Slot } | { kind: 'none' };

// view.ts
export type CellView =
	| { kind: 'walk'; walk: WalkView }
	| { kind: 'expected'; at: string; time: string; who: string | null; mine: boolean }
	| { kind: 'none' };
export function toCellView(
	cell: DayCell, rows: Map<number, WalkRow>, s: Settings,
	who: (slot: Slot) => { name: string; mine: boolean } | null
): CellView;

// +page.server.ts: load отримує { locals } і додає до відповіді
turn: { name: string; mine: boolean; when: string; time: string } | null   // time — fmtTime прогнозу наступної прогулянки
```

- [ ] **Step 1: Тести комірок, що падають** (`cells.test.ts`): у наявному першому тесті очікування стає `{ kind: 'expected', at: nextWalk(walks, now, S).at, slot: 0 }`; додати:

```ts
const slots = (cells: DayCell[]) => cells.map((c) => (c.kind === 'expected' ? c.slot : null));
test('expected cells carry their slot', () => {
	expect(slots(dayCells(history(14), k('2026-12-11T07:00'), S))).toEqual([0, 1, 2]);
	expect(slots(dayCells([...history(14), w('2026-12-11T07:50')], k('2026-12-11T09:00'), S))).toEqual([null, 1, 2]);
	expect(slots(dayCells([...history(14), w('2026-12-11T14:05')], k('2026-12-11T15:00'), S))).toEqual([null, 2, null]);
});
```

- [ ] **Step 2: Тести головної, що падають** (`page.server.db.test.ts`; подивись, як наявні тести викликають `load`, і передай подію з `locals.user`). Час у `load` справжній, тому графік заповнюється повністю однією людиною:

```ts
const fill = async (userId: number) => {
	for (let weekday = 0; weekday < 7; weekday++) for (const slot of [0, 1, 2] as const) await setScheduleCell({ weekday, slot, userId });
};
test('empty schedule: no turn, expected cells have no name', async () => {
	const data = (await load(event(user))) as Home;
	expect(data.turn).toBeNull();
	for (const c of data.cells) if (c.kind === 'expected') expect(c).toMatchObject({ who: null, mine: false });
});
test('my turn: turn and expected cells are mine', async () => {
	await fill(user.id);
	const data = (await load(event(user))) as Home;
	expect(data.turn).toMatchObject({ name: 'Олена', mine: true });
	expect(data.turn!.time).toMatch(/^\d{2}:\d{2}$/);
	expect(data.turn!.when).toMatch(/^(Завтра, )?(ранок|обід|вечір)$/i);
	for (const c of data.cells) if (c.kind === 'expected') expect(c).toMatchObject({ who: 'Олена', mine: true });
});
test('partner\'s turn: named, not mine', async () => {
	const partner = await addUser('yuriy@example.com', 'Юра');
	await fill(partner);
	const data = (await load(event(user))) as Home;
	expect(data.turn).toMatchObject({ name: 'Юра', mine: false });
});
```

- [ ] **Step 3: Запустити обидва файли тестів** — FAIL.
- [ ] **Step 4: Реалізувати.** `dayCells`: перша очікувана комірка має `next.slot`, наступні — свій слот із циклу. У `load`: поруч із наявними запитами взяти `people()` і `scheduleCells()`; `who` для комірок — `whoOf(cells, people, locals.user!.id, weekdayOf(today), slot)`; `turn` — `turnOf(cells, people, locals.user!.id, next, today)` плюс `time: fmtTime(next.at, s.tz)`. `nextWalk` викликати один раз і з нього ж брати наявний `nextAt`.
- [ ] **Step 5: Розмітка** за прототипом (`home()` і стилі `.turn`, `.who-line` у `docs/prototype/schedule.html`):
  - `src/routes/+page.svelte`: між `<section class="hero">` і `<p class="title">` про «Малявка не пісяна», лише коли `data.turn`:

    ```svelte
    <div class="turn" class:is-mine={data.turn.mine && !late} class:is-late={late} role="status">
    	<PersonBadge name={data.turn.name} mine={data.turn.mine} />
    	<div>
    		<div class="caption muted">{data.turn.when}, {late ? 'вже час' : `≈ ${data.turn.time}`}</div>
    		<div class="action who">{data.turn.mine ? 'Твоя черга гуляти' : `Гуляє ${data.turn.name}`}</div>
    	</div>
    </div>
    ```

    `late` — наявна похідна сторінки (`now > Date.parse(data.nextAt)`). Стилі: звичайний рядок на `--surface`; `.is-mine` — без тла, рамка 2px `--ink`; `.is-late` — рамка 2px `--late`, головний текст кольору `--late`.
  - `src/lib/components/DayCells.svelte`: в очікуваній комірці між часом і «очікуємо»/«вже час», лише коли `cell.who`: `<span class="caption who-line"><PersonBadge name={cell.who} mine={cell.mine} size="mini" />{cell.mine ? 'ти' : cell.who}</span>`.
  - Більше на головній нічого не міняти: форма запису, шторки, гра й фонове оновлення лишаються як є.
- [ ] **Step 6: `npm run test:unit`, `npm run test:db`, `npm run check`, `npm run build`** — усе зелене, 0 попереджень.
- [ ] **Step 7: Commit** `feat: whose turn on the home page`

---

### Task 5: Ім'я в нагадуванні Slack

**Files:**
- Modify: `src/lib/walks/format.ts`, `src/lib/walks/format.test.ts`
- Modify: `src/lib/server/scheduler.ts`, `src/lib/server/scheduler.db.test.ts`

**Interfaces:**
- Consumes: Task 1 (`weekdayOf`), Task 2 (`scheduleOwner`, `setScheduleCell`).
- Produces: `slackReminderText(last: Walk | null, now: Date, s: Settings, turn: string | null = null): string` — після «⏰ Час вигуляти Рутіка.» додає « Черга: {turn}.», якщо `turn` заданий.

- [ ] **Step 1: Тести, що падають**

```ts
// format.test.ts, до наявних перевірок slackReminderText
expect(slackReminderText(w('2026-12-11T14:10'), k('2026-12-11T20:40'), S, 'Юра')).toBe('⏰ Час вигуляти Рутіка. Черга: Юра. Остання прогулянка була о 14:10 (6 год тому).');
expect(slackReminderText(null, k('2026-12-11T08:30'), S, 'Світлана')).toBe('⏰ Час вигуляти Рутіка. Черга: Світлана.');

// scheduler.db.test.ts; 2026-12-11 — п'ятниця (день 4)
test('the reminder names whose turn it is', async () => {
	await setScheduleCell({ weekday: 4, slot: 2, userId });
	await walkAt('2026-12-11T07:45');
	await walkAt('2026-12-11T14:10');
	expect(await reminderTick(k('2026-12-11T20:30'))).toBe('sent');
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toBe('⏰ Час вигуляти Рутіка. Черга: Юрій. Остання прогулянка була о 14:10 (6 год тому).');
});
test('another slot\'s owner is not named', async () => {
	await setScheduleCell({ weekday: 4, slot: 1, userId });
	expect(await reminderTick(k('2026-12-11T08:30'))).toBe('sent');
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toBe('⏰ Час вигуляти Рутіка.');
});
```

Наявні тести нагадувань (без графіка) мають пройти без змін.

- [ ] **Step 2: Запустити обидва файли** — FAIL.
- [ ] **Step 3: Реалізувати.** У `reminderTick` власника шукати лише тоді, коли нагадування справді надсилається: `const owner = await scheduleOwner(weekdayOf(decision.dogDate), decision.slot)`; у текст іде `owner?.name ?? null`. Порядок «спершу позначка, потім Slack» не міняти.
- [ ] **Step 4: `npm test`, `npm run check`** — усе зелене.
- [ ] **Step 5: Commit** `feat: reminder names whose turn it is`

---

## Після злиття: розгортання

Не завдання для виконавця коду; робиться разом із розгортанням і лише з дозволу власника.

1. `./scripts/deploy.sh` застосує міграцію: таблиця `walk_schedule` з'явиться порожньою.
2. Графік із картинки власника вноситься разовим запитом на сервері (імена акаунтів там зараз `Iurii` і `Svitlana`; запит нічого не перезаписує):

```sql
insert into walk_schedule (weekday, slot, user_id)
select v.weekday, v.slot, u.id
from (values
	(0,0,'Svitlana'),(1,0,'Iurii'),(2,0,'Iurii'),(3,0,'Iurii'),(4,0,'Svitlana'),(5,0,'Svitlana'),(6,0,'Svitlana'),
	(0,1,'Svitlana'),(1,1,'Svitlana'),(2,1,'Svitlana'),(3,1,'Svitlana'),(4,1,'Svitlana'),(5,1,'Svitlana'),(6,1,'Iurii'),
	(0,2,'Iurii'),(1,2,'Svitlana'),(2,2,'Svitlana'),(3,2,'Svitlana'),(4,2,'Iurii'),(5,2,'Svitlana'),(6,2,'Iurii')
) as v(weekday, slot, name)
join users u on u.display_name = v.name
on conflict (weekday, slot) do nothing;
```

   Має вставитися 21 рядок; перевірка: `select count(*) from walk_schedule` дає 21.
3. Ручна перевірка на телефоні обома акаунтами: головна вміщається на один екран і показує правильну людину; «Графік» відкривається з меню, тап міняє клітинку, зміна видна на головній і в другої людини; прогулянка записується як раніше.
