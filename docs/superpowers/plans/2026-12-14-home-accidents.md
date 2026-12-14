# «Сталося вдома» і нова головна: план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Додати запис «сталося вдома» (що, скільки, де) і перебудувати головну: три комірки дня вгорі, блок запису внизу, все на одному екрані.

**Architecture:** Домашні записи живуть в окремій таблиці `home_accidents` з власним репозиторієм і діями; код прогулянок, прогнозу й нагадувань їх не читає. Єдиний спільний показник — «остання пісь». Правила (тексти, вміст комірок) — чисті функції в `src/lib/walks`, сторінки лише показують готові дані.

**Tech Stack:** SvelteKit 3 (Svelte 5 runes), TypeScript, PostgreSQL 16 + Drizzle, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-14-home-accidents-design.md`. Прототип із точним виглядом і текстами: `docs/prototype/accident-at-home.html` (`cd docs && python3 -m http.server 5198 --bind 127.0.0.1`, далі `/prototype/accident-at-home.html`).

## Global Constraints

- Тест спершу: кожен тест має впасти до реалізації. Команди: `npm run test:unit`, `npm run test:db` (потрібна база: `docker start rutik-db-1`), `npm run check`.
- Домашній запис ніколи не потрапляє в `recentWalks`, `nextWalk`, `decideReminder`, «N з 3», «Остання прогулянка».
- Кольори й розміри лише з `docs/design-system/tokens.css`; червоний — `--danger`, текст на ньому — `--on-cone`. Нових токенів не додавати.
- Тексти інтерфейсу українською, дослівно з цього плану; якщо план мовчить — з прототипу.
- У файлах `src/routes` імпорти через `#lib/...` з розширенням `.ts`; усередині `src/lib` — відносні без розширення, як у сусідніх файлах.
- Місця: коди `floor`, `sofa`, `bed`; на кнопці «підлога», «диван», «ліжко»; у реченні «на підлогу», «на диван», «на ліжко».
- Лічильники 0–9; у домашнього запису сума не менша за 1.
- Фрагменти тестів показують назви й перевірки; імпорти, `beforeEach` та імена змінних користувача (`userId`, `u1`, `user.id`) бери з сусідніх тестів того ж файла чи теки.
- Коміти закінчуються рядком `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Не пушити.

## Review Focus

- Прогулянка одразу після домашнього запису тієї ж людини (менше хвилини) має записатись: захист від подвійного дотику в кожної таблиці свій. Тест у Task 3.
- День, у якому є лише домашній запис, має бути в історії й рахуватись у сторінках. Тест у Task 4.
- Зміна домашнього запису на 0 пісь і 0 как має відхилятись сервером, а не лише кнопкою. Тест у Task 2.
- Домашній запис о 01:30 належить учорашньому «собачому дню» (день починається о 02:00): на головній його сьогодні немає. Тест у Task 3.
- Четверта прогулянка за день і день, де прогноз уже на завтра: комірок не менше трьох, зайвих «очікуємо» немає. Тести в Task 1.

---

### Task 1: Правила — місця, текст Slack, комірки дня

**Files:**
- Create: `src/lib/walks/accidents.ts`, `src/lib/walks/accidents.test.ts`
- Create: `src/lib/walks/cells.ts`, `src/lib/walks/cells.test.ts`

**Interfaces:**
- Consumes: `nextWalk`, `expectedSlotMinutes` з `./forecast`; `atDogDayMinutes`, `dogDate`, `fmtTime` з `./time`; `marks` з `./format`; `S`, `k`, `w`, `history` з `./testkit`.
- Produces:
  - `type Place = 'floor' | 'sofa' | 'bed'`; `const PLACES: readonly Place[]` (у цьому порядку)
  - `type Accident = { id: number; happenedAt: Date; userId: number; place: Place; peeCount: number; pooCount: number; createdAt: Date }`
  - `placeName(p: Place): string` → «підлога» | «диван» | «ліжко»
  - `placeInto(p: Place): string` → «на підлогу» | «на диван» | «на ліжко»
  - `isPlace(v: unknown): v is Place`
  - `slackAccidentText(a: Accident, userName: string, s: Settings): string`
  - `type DayCell = { kind: 'walk'; walk: Walk } | { kind: 'expected'; at: Date } | { kind: 'none' }`
  - `dayCells(walks: Walk[], now: Date, s: Settings): DayCell[]`

- [ ] **Step 1: Тести місць і Slack** (`accidents.test.ts`)

```ts
const a = (place: Place, pee: number, poo: number): Accident =>
	({ id: 1, happenedAt: k('2026-12-14T16:30'), userId: 1, place, peeCount: pee, pooCount: poo, createdAt: k('2026-12-14T16:30') });

test('place names', () => {
	expect(PLACES.map(placeName)).toEqual(['підлога', 'диван', 'ліжко']);
	expect(PLACES.map(placeInto)).toEqual(['на підлогу', 'на диван', 'на ліжко']);
});
test('isPlace accepts only the three codes', () => {
	expect(['floor', 'sofa', 'bed'].every(isPlace)).toBe(true);
	expect([undefined, '', 'kitchen', 1].some(isPlace)).toBe(false);
});
test('slack text names the place and shows only non-zero marks', () => {
	expect(slackAccidentText(a('sofa', 1, 0), 'Юрій', S)).toBe('😤 Рутік нашкодила на диван о 16:30 · Юрій · 💦');
	expect(slackAccidentText(a('bed', 2, 1), 'Олена', S)).toBe('😤 Рутік нашкодила на ліжко о 16:30 · Олена · 💦💦 💩');
});
```

- [ ] **Step 2:** `npm run test:unit -- accidents` → FAIL (модуля немає).
- [ ] **Step 3:** Реалізувати `accidents.ts`. Позначки — `marks()` з `./format`.
- [ ] **Step 4:** `npm run test:unit -- accidents` → PASS.
- [ ] **Step 5: Тести комірок** (`cells.test.ts`). `history(14)` дає медіани 07:45, 14:10, 20:10.

```ts
const kinds = (cells: DayCell[]) => cells.map((c) => c.kind);
const at = (c: DayCell) => (c.kind === 'expected' ? fmtTime(c.at, S.tz) : null);

test('no walks yet: three expected cells, the first is the forecast', () => {
	const walks = history(14), now = k('2026-12-11T07:00');
	const cells = dayCells(walks, now, S);
	expect(kinds(cells)).toEqual(['expected', 'expected', 'expected']);
	expect(cells[0]).toEqual({ kind: 'expected', at: nextWalk(walks, now, S).at });
	expect(cells.slice(1).map(at)).toEqual(['14:10', '20:10']);
});
test('walks fill cells in time order, the rest are expected', () => {
	const morning = w('2026-12-11T07:50'), day = w('2026-12-11T14:05');
	const cells = dayCells([...history(14), day, morning], k('2026-12-11T16:30'), S);
	expect(cells.slice(0, 2)).toEqual([{ kind: 'walk', walk: morning }, { kind: 'walk', walk: day }]);
	expect(kinds(cells)).toEqual(['walk', 'walk', 'expected']);
});
test('skipped morning: one walk, one expected, one none', () => {
	const cells = dayCells([...history(14), w('2026-12-11T14:05')], k('2026-12-11T15:00'), S);
	expect(kinds(cells)).toEqual(['walk', 'expected', 'none']);
});
test('forecast already on tomorrow: remaining cells are none', () => {
	const cells = dayCells([...history(14), w('2026-12-11T20:30')], k('2026-12-11T21:00'), S);
	expect(kinds(cells)).toEqual(['walk', 'none', 'none']);
});
test('a fourth walk adds a fourth cell and no expected ones', () => {
	const today = ['07:50', '12:00', '16:00', '20:30'].map((t) => w(`2026-12-11T${t}`));
	expect(kinds(dayCells([...history(14), ...today], k('2026-12-11T21:00'), S))).toEqual(['walk', 'walk', 'walk', 'walk']);
});
test('yesterday walks are not in today cells', () => {
	const cells = dayCells(history(14), k('2026-12-11T07:00'), S);
	expect(cells.some((c) => c.kind === 'walk')).toBe(false);
});
```

- [ ] **Step 6:** `npm run test:unit -- cells` → FAIL.
- [ ] **Step 7:** Реалізувати `dayCells`: прогулянки сьогоднішнього `dogDate` за зростанням часу; далі до трьох комірок із черги часів. Черга: якщо `nextWalk(...).dogDate` — сьогодні, то `[next.at, ...]` і для кожного слота після `next.slot` — `atDogDayMinutes(today, expectedSlotMinutes(slot, walks, now, s), s)`; інакше порожня. Коли черга скінчилась — `{ kind: 'none' }`.
- [ ] **Step 8:** `npm run test:unit` → усі PASS.
- [ ] **Step 9:** Commit: `feat: rules for home accidents and day cells`.

---

### Task 2: База — таблиця, репозиторій, спільна «остання пісь»

**Files:**
- Modify: `src/lib/server/db/schema.ts`; Create: міграція `drizzle/0001_*.sql` (`npx drizzle-kit generate`)
- Create: `src/lib/server/accidents/repo.ts`, `src/lib/server/accidents/repo.db.test.ts`
- Modify: `src/lib/server/walks/repo.ts` (`lastPeeAt`, експорт `count`), `src/lib/server/walks/repo.db.test.ts`, `test/db.ts` (додати `home_accidents` до `TRUNCATE`)

**Interfaces:**
- Consumes: `Accident`, `Place`, `isPlace` (Task 1); `WalkInputError`, `validateCounts` з `../walks/repo`.
- Produces (`accidents/repo.ts`):
  - `type AccidentRow = Accident & { userName: string }`
  - `validateAccident(place: unknown, pee: unknown, poo: unknown): { place: Place; peeCount: number; pooCount: number }` — кидає `WalkInputError`
  - `createAccident(a: { userId: number; place: Place; peeCount: number; pooCount: number; now: Date }): Promise<{ accident: Accident; created: boolean }>`
  - `updateAccident(id: number, a: { happenedAt: Date; place: Place; peeCount: number; pooCount: number; now: Date }): Promise<boolean>`
  - `deleteAccident(id: number): Promise<boolean>`
  - `accidentsBetween(from: Date, to: Date): Promise<AccidentRow[]>` — `from <= happened_at < to`, за зростанням часу
- Changes: `lastPeeAt()` повертає пізніший із двох часів: прогулянка з пісь або домашній запис із пісь.

Таблиця `home_accidents`: `id serial pk`, `happened_at timestamptz not null` (індекс), `user_id integer not null → users.id`, `place text not null` з check `in ('floor','sofa','bed')`, `pee_count`/`poo_count smallint not null` з check `between 0 and 9` кожен і check `pee_count + poo_count >= 1`, `created_at`, `updated_at timestamptz not null`.

Повідомлення помилок: місце — «Оберіть місце: підлога, диван або ліжко.»; обидва нулі — «Позначте, що саме сталося.»; час — «Вкажіть дату й час.» і «Час не може бути в майбутньому.» (поріг як у прогулянки: `now + 60 с`).

- [ ] **Step 1: Тести** (`repo.db.test.ts`; `beforeEach`: `resetDb()`, `userId = await addUser(...)`)

```ts
const now = new Date('2026-12-14T14:30:00Z');

test('validateAccident rejects unknown place and all-zero counts', () => {
	expect(() => validateAccident('kitchen', '1', '0')).toThrow(WalkInputError);
	expect(() => validateAccident('sofa', '0', '0')).toThrow('Позначте, що саме сталося.');
	expect(validateAccident('sofa', '1', '0')).toEqual({ place: 'sofa', peeCount: 1, pooCount: 0 });
});
test('createAccident stores now, place and counts', async () => {
	const { accident, created } = await createAccident({ userId, place: 'bed', peeCount: 1, pooCount: 2, now });
	expect(created).toBe(true);
	expect(accident).toMatchObject({ happenedAt: now, userId, place: 'bed', peeCount: 1, pooCount: 2 });
});
test('second accident from the same person within 60 s returns the first', async () => {
	const first = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	const again = await createAccident({ userId, place: 'sofa', peeCount: 1, pooCount: 0, now: new Date(now.getTime() + 59_000) });
	expect(again).toEqual({ accident: first.accident, created: false });
	const later = await createAccident({ userId, place: 'sofa', peeCount: 1, pooCount: 0, now: new Date(now.getTime() + 61_000) });
	expect(later.created).toBe(true);
});
test('a walk a moment earlier does not block an accident, and the reverse', async () => {
	await createWalk({ userId, peeCount: 2, pooCount: 1, now });
	expect((await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now: new Date(now.getTime() + 5_000) })).created).toBe(true);
	expect((await createWalk({ userId, peeCount: 2, pooCount: 1, now: new Date(now.getTime() + 70_000) })).created).toBe(true);
});
test('updateAccident changes time, place and counts; rejects zeros and the future', async () => {
	const { accident } = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	const at = new Date('2026-12-14T12:00:00Z');
	expect(await updateAccident(accident.id, { happenedAt: at, place: 'sofa', peeCount: 0, pooCount: 1, now })).toBe(true);
	expect(await accidentsBetween(new Date('2026-12-14T00:00:00Z'), new Date('2026-12-15T00:00:00Z')))
		.toMatchObject([{ happenedAt: at, place: 'sofa', peeCount: 0, pooCount: 1, userName: 'Олена' }]);
	await expect(updateAccident(accident.id, { happenedAt: at, place: 'sofa', peeCount: 0, pooCount: 0, now })).rejects.toThrow(WalkInputError);
	await expect(updateAccident(accident.id, { happenedAt: new Date(now.getTime() + 120_000), place: 'sofa', peeCount: 1, pooCount: 0, now })).rejects.toThrow('Час не може бути в майбутньому.');
	expect(await updateAccident(999, { happenedAt: at, place: 'sofa', peeCount: 1, pooCount: 0, now })).toBe(false);
});
test('deleteAccident removes the record once', async () => {
	const { accident } = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	expect(await deleteAccident(accident.id)).toBe(true);
	expect(await deleteAccident(accident.id)).toBe(false);
});
test('the database itself refuses an all-zero record', async () => {
	await expect(db.insert(homeAccidents).values({ happenedAt: now, userId, place: 'floor', peeCount: 0, pooCount: 0, createdAt: now, updatedAt: now })).rejects.toThrow();
});
```

У `walks/repo.db.test.ts` додати:

```ts
test('lastPeeAt is the later of a walk pee and a home pee; a home poo does not count', async () => {
	const t = (h: number) => new Date(Date.UTC(2026, 11, 14, h));
	await createWalk({ userId, peeCount: 1, pooCount: 0, now: t(8) });
	await createAccident({ userId, place: 'floor', peeCount: 0, pooCount: 1, now: t(10) });
	expect(await lastPeeAt()).toEqual(t(8));
	await createAccident({ userId, place: 'sofa', peeCount: 1, pooCount: 0, now: t(12) });
	expect(await lastPeeAt()).toEqual(t(12));
	await createWalk({ userId, peeCount: 2, pooCount: 0, now: t(14) });
	expect(await lastPeeAt()).toEqual(t(14));
});
```

- [ ] **Step 2:** `npm run test:db -- accidents/repo` → FAIL (модуля й таблиці немає).
- [ ] **Step 3:** Додати `homeAccidents` у `schema.ts`; `npx drizzle-kit generate`; перевірити, що нова міграція лише створює `home_accidents`; додати таблицю в `TRUNCATE` у `test/db.ts`.
- [ ] **Step 4:** Реалізувати `accidents/repo.ts`. `createAccident` повторює `createWalk`: транзакція, `pg_advisory_xact_lock(userId)`, пошук свого запису в `home_accidents` за останні 60 с за `created_at`. Змінити `lastPeeAt`.
- [ ] **Step 5:** `npm run test:db` → усі PASS; `npm run check` → 0 помилок.
- [ ] **Step 6:** Commit: `feat: home_accidents table and repository`.

---

### Task 3: Головна — дані й дії сервера

**Files:**
- Create: `src/lib/server/accidents/actions.ts`, `src/lib/server/accidents/actions.db.test.ts`
- Modify: `src/lib/server/walks/view.ts`, `src/routes/+page.server.ts`, `src/routes/page.server.db.test.ts`

**Interfaces:**
- Consumes: Task 1 і Task 2; `toView`, `WalkView`; `dogDate`, `dogDayStart`, `addDays`, `fmtTime`, `toLocalInput`, `parseLocalInput` з `walks/time`.
- Produces:
  - `view.ts`: `type AccidentView = { id: number; time: string; userName: string; place: Place; peeCount: number; pooCount: number; localInput: string }`; `toAccidentView(row: AccidentRow, s: Settings): AccidentView`; `type CellView = { kind: 'walk'; walk: WalkView } | { kind: 'expected'; at: string; time: string } | { kind: 'none' }` (`at` — ISO, `time` — HH:MM)
  - `accidents/actions.ts`: `editAccidentAction(form: FormData, now: Date)`, `deleteAccidentAction(form: FormData)` — той самий тип результату, що в `walks/actions.ts`. Поля: `id`, `happenedAt` (datetime-local), `place`, `pee`, `poo`. Зниклий запис: 404 «Цього запису вже немає.»
  - `load` головної повертає: `last`, `lastPeeAt`, `nextAt`, `maxLocalInput` — без змін; **нове** `cells: CellView[]`, `walkCount: number` (прогулянок сьогодні), `accidents: AccidentView[]` (домашні записи сьогоднішнього «собачого дня», за зростанням часу). Поле `today` зникає.
  - Дії головної: наявні `walk`, `edit`, `delete`; **нові** `accident` (поля `place`, `pee`, `poo`; успіх: `{ ok: true, created: boolean, time: string, place: Place }`; помилка вводу: 400 з `message`), `editAccident`, `deleteAccident`.
  - Slack: `accident` при `created` надсилає `slackAccidentText(...)` так само, як `walk` (не чекаючи, без винятків назовні).

- [ ] **Step 1: Тести дій** (`actions.db.test.ts`), за зразком `walks/actions.db.test.ts`

```ts
test('editAccidentAction updates the record', async () => {
	const { accident } = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	const r = await editAccidentAction(fd({ id: String(accident.id), happenedAt: '2026-12-14T10:00', place: 'bed', pee: '0', poo: '2' }), now);
	expect(r).toEqual({ ok: true });
});
test('editAccidentAction answers 400 for zeros, bad place and bad time; 404 for a missing record', async () => {
	const { accident } = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	const base = { id: String(accident.id), happenedAt: '2026-12-14T10:00', place: 'bed', pee: '1', poo: '0' };
	for (const bad of [{ pee: '0' }, { place: 'roof' }, { happenedAt: '' }])
		expect(await editAccidentAction(fd({ ...base, ...bad }), now)).toMatchObject({ status: 400 });
	expect(await editAccidentAction(fd({ ...base, id: '999' }), now)).toMatchObject({ status: 404, data: { message: 'Цього запису вже немає.' } });
});
test('deleteAccidentAction deletes once', async () => {
	const { accident } = await createAccident({ userId, place: 'floor', peeCount: 1, pooCount: 0, now });
	expect(await deleteAccidentAction(fd({ id: String(accident.id) }))).toEqual({ ok: true });
	expect(await deleteAccidentAction(fd({ id: String(accident.id) }))).toMatchObject({ status: 404 });
});
```

- [ ] **Step 2: Тести головної** (додати в `page.server.db.test.ts`; наявні тести, що читають `today`, перевести на `cells`/`walkCount`)

```ts
test('accident action records a home accident and notifies Slack once', async () => {
	const r = await actions.accident(event(user, { place: 'sofa', pee: '1', poo: '0' }));
	expect(r).toMatchObject({ ok: true, created: true, place: 'sofa' });
	await vi.waitFor(() => expect(sendSlack).toHaveBeenCalledTimes(1));
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toMatch(/^😤 Рутік нашкодила на диван о \d\d:\d\d · Олена · 💦$/);
});
test('accident action rejects zeros and unknown place without Slack', async () => {
	expect(await actions.accident(event(user, { place: 'sofa', pee: '0', poo: '0' }))).toMatchObject({ status: 400 });
	expect(await actions.accident(event(user, { place: 'roof', pee: '1', poo: '0' }))).toMatchObject({ status: 400 });
	expect(sendSlack).not.toHaveBeenCalled();
});
test('a home accident never counts as a walk', async () => {
	const before = (await load(event(user))) as Home;
	await actions.accident(event(user, { place: 'floor', pee: '1', poo: '1' }));
	const after = (await load(event(user))) as Home;
	expect(after.walkCount).toBe(before.walkCount);
	expect(after.last).toEqual(before.last);
	expect(after.nextAt).toBe(before.nextAt);
	expect(after.cells.map((c) => c.kind)).toEqual(before.cells.map((c) => c.kind));
	expect(after.accidents).toMatchObject([{ place: 'floor', peeCount: 1, pooCount: 1, userName: 'Олена' }]);
	expect(after.lastPeeAt).not.toBeNull();
});
test('a walk right after a home accident is recorded as a walk', async () => {
	await actions.accident(event(user, { place: 'floor', pee: '1', poo: '0' }));
	expect(await actions.walk(event(user, { pee: '2', poo: '1' }))).toMatchObject({ ok: true, created: true });
	expect(((await load(event(user))) as Home).walkCount).toBe(1);
});
test('load shows only accidents of the current dog day', async () => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(k('2026-12-14T10:00'));
	await createAccident({ userId: user.id, place: 'bed', peeCount: 1, pooCount: 0, now: k('2026-12-14T01:30') }); // ще вчорашній день
	await createAccident({ userId: user.id, place: 'sofa', peeCount: 1, pooCount: 0, now: k('2026-12-14T02:30') });
	expect(((await load(event(user))) as Home).accidents.map((a) => a.place)).toEqual(['sofa']);
	vi.useRealTimers();
});
test('load returns at least three cells', async () => {
	expect(((await load(event(user))) as Home).cells.length).toBeGreaterThanOrEqual(3);
});
```

Окремий модульний тест анти-цілі в `src/lib/walks/forecast.test.ts` не потрібен: `nextWalk` і `decideReminder` приймають лише `Walk[]`, а `recentWalks` читає лише `walks` — це перевіряє тест «never counts as a walk».

- [ ] **Step 3:** `npm run test:db -- actions page.server` → нові тести FAIL.
- [ ] **Step 4:** Реалізувати `toAccidentView`, `CellView`, `accidents/actions.ts`, зміни в `+page.server.ts`. Сьогоднішні домашні записи: `accidentsBetween(dogDayStart(today, s), dogDayStart(addDays(today, 1), s))`.
- [ ] **Step 5:** `npm run test:db` → PASS. `npm run check` покаже помилки в `+page.svelte` через зникле `today` — їх закриває Task 5; щоб проміжний коміт збирався, у `+page.svelte` тимчасово замінити список «Сьогодні» на `data.walkCount` і комірки без стилів.
- [ ] **Step 6:** `npm run check` → 0 помилок. Commit: `feat: home page data and actions for home accidents`.

---

### Task 4: Історія — спільний список дня

**Files:**
- Modify: `src/lib/server/walks/repo.ts` (`historyPage`), `src/lib/server/walks/repo.db.test.ts`
- Modify: `src/routes/history/+page.server.ts`, `src/routes/history/page.server.db.test.ts`

**Interfaces:**
- Consumes: `AccidentRow`, `accidentsBetween` (Task 2); `toAccidentView`, `AccidentView` (Task 3).
- Produces:
  - `historyPage(page, s)` → `{ days: { dogDate: string; walks: WalkRow[]; accidents: AccidentRow[] }[]; page: number; pages: number }`. Дні — об'єднання днів із прогулянками і днів із домашніми записами; обидва списки дня за спаданням часу.
  - `load` історії: кожен день `{ title: string; count: number; homeCount: number; entries: HistoryEntry[] }`, де `type HistoryEntry = ({ kind: 'walk' } & WalkView) | ({ kind: 'accident' } & AccidentView)` (експортувати з `view.ts`), `entries` за спаданням часу; `count` — лише прогулянки.
  - Дії історії: наявні `edit`, `delete`; нові `editAccident`, `deleteAccident`.

- [ ] **Step 1: Тести**

`repo.db.test.ts`:
```ts
test('historyPage includes days that have only a home accident and counts them in paging', async () => {
	for (let d = 1; d <= 7; d++) await createWalk({ userId, peeCount: 1, pooCount: 1, now: k(`2026-12-0${d}T10:00`) });
	await createAccident({ userId, place: 'sofa', peeCount: 1, pooCount: 0, now: k('2026-12-08T10:00') });
	const first = await historyPage(0, S);
	expect(first.pages).toBe(2);
	expect(first.days[0]).toMatchObject({ dogDate: '2026-12-08', walks: [], accidents: [{ place: 'sofa' }] });
	expect((await historyPage(1, S)).days.map((d) => d.dogDate)).toEqual(['2026-12-01']);
});
```

`history/page.server.db.test.ts`:
```ts
test('a day lists walks and home accidents together, newest first, and counts them apart', async () => {
	await createWalk({ userId: user.id, peeCount: 2, pooCount: 1, now: k('2026-12-10T08:00') });
	await createAccident({ userId: user.id, place: 'bed', peeCount: 1, pooCount: 0, now: k('2026-12-10T12:00') });
	await createWalk({ userId: user.id, peeCount: 1, pooCount: 0, now: k('2026-12-10T14:00') });
	const [day] = ((await load(event(user))) as History).days;
	expect(day).toMatchObject({ count: 2, homeCount: 1 });
	expect(day.entries.map((e) => [e.kind, e.time])).toEqual([['walk', '14:00'], ['accident', '12:00'], ['walk', '08:00']]);
});
test('history edits and deletes a home accident', async () => {
	const { accident } = await createAccident({ userId: user.id, place: 'bed', peeCount: 1, pooCount: 0, now: k('2026-12-10T12:00') });
	const id = String(accident.id);
	expect(await actions.editAccident(event(user, { id, happenedAt: '2026-12-10T11:00', place: 'sofa', pee: '1', poo: '1' }))).toEqual({ ok: true });
	expect(await actions.deleteAccident(event(user, { id }))).toEqual({ ok: true });
});
```

- [ ] **Step 2:** `npm run test:db -- repo history` → нові FAIL.
- [ ] **Step 3:** Реалізувати. У `historyPage` перелік дат — `union` двох `select distinct` з тим самим зсувом; для показаних дат додати `accidentsBetween` на той самий проміжок і розкласти за `dogDate(happenedAt)`. Фільтр порожніх днів — «немає ні прогулянок, ні домашніх записів».
- [ ] **Step 4:** У `history/+page.svelte` перейти на `day.entries` (тимчасово показувати домашній запис рядком прогулянки без «Змінити»; остаточний вигляд — Task 5). `npm run test:db` → PASS; `npm run check` → 0 помилок.
- [ ] **Step 5:** Commit: `feat: history lists home accidents with walks`.

---

### Task 5: Інтерфейс — головна, шторка домашнього запису, історія

**Files:**
- Create: `src/lib/components/DayCells.svelte`, `HomeSwitch.svelte`, `PlacePicker.svelte`, `AccidentSheet.svelte`
- Modify: `src/routes/+page.svelte`, `src/routes/history/+page.svelte`, `src/lib/components/WalkRow.svelte` (або новий `AccidentRow.svelte`), `src/app.css` (лише якщо клас потрібен на двох сторінках), `docs/design-system/README.md`

**Interfaces:**
- Consumes: `load` і дії з Task 3 і 4; `placeName`, `placeInto`, `PLACES` з `#lib/walks/accidents.ts`; `marks`, `marksLabel` з `#lib/walks/format.ts`; наявні `Stepper`, `Sheet`, `EditSheet`.
- Produces: нічого для інших задач.

Вигляд, порядок і тексти — як у прототипі. Що з прототипу не видно і треба зробити саме так:

- **Форма одна.** `action` дорівнює `?/accident`, коли перемикач увімкнений, інакше `?/walk`. Місце йде прихованим полем `place`.
- **Перемикач** — `<button type="button" role="switch" aria-checked aria-label="Сталося вдома">`, підпис «вдома» / «ай-яй-яй». Увімкнення: `pee = 1`, `poo = 0`, `place = 'floor'`; вимкнення: `pee = 2`, `poo = 1`.
- **Після відповіді `?/accident`:** перемикач вимикається і лічильники 2/1 — і при `created: true`, і при `created: false`. Сповіщення: `Записано: ${placeInto(place)} о ${time}`; при `created: false` — помилкове «Запис „вдома“ вже зроблено хвилину тому.». При 400 чи збої мережі перемикач лишається ввімкненим, сповіщення з текстом помилки.
- **Кнопка «Нашкодила вдома»** неактивна, коли `pee + poo === 0` або йде запит.
- **Обличчя 😤** хитається лише в момент увімкнення (клас на один показ); при `prefers-reduced-motion: reduce` не рухається.
- **Комірка `expected`:** «≈ HH:MM» і «очікуємо»; запізнення рахує сторінка: `now > Date.parse(cell.at)` → клас запізнення і «вже час» (той самий `now`, що оновлюється раз на 30 с). Комірка `none`: «—» і «сьогодні вже ні». Комірка `walk` — кнопка, що відкриває `EditSheet`; `aria-label="Змінити прогулянку о HH:MM"`.
- **Позначка домашнього запису** — кнопка «😤 на диван 16:30 💦», `aria-label="Змінити запис «вдома» о HH:MM"`, відкриває `AccidentSheet`.
- **`AccidentSheet`** повторює `EditSheet`: заголовок «Вдома, {ім'я}», поле «Коли сталося» (`name="happenedAt"`), `PlacePicker`, лічильники, «Зберегти зміни» (неактивна при 0/0), «Видалити запис» → підтвердження «Видалити запис „вдома“ о HH:MM?» з «Видалити запис» і «Залишити», «Скасувати». Дії `?/editAccident`, `?/deleteAccident`. Текст зниклого запису для оновлення списку: «Цього запису вже немає.»
- **Розкладка головної:** відступ між блоками `--space-4` лише на цій сторінці; блок запису `margin-top: auto`; відступи сторінки зверху й знизу враховують `env(safe-area-inset-top)` і `env(safe-area-inset-bottom)`; сповіщення `position: fixed` угорі (нижче безпечної зони), не внизу.
- **Історія:** заголовок дня `{title}, {count} з 3` і, якщо `homeCount > 0`, `, вдома {homeCount}`. Рядок домашнього запису: час, ім'я з приглушеним підписом `placeInto(place)`, позначки, «Змінити» (`aria-label="Змінити запис «вдома» о HH:MM"`). Порожня історія: «Записів ще немає.»
- **`docs/design-system/README.md`:** описати перемикач, комірки дня, позначку домашнього запису, вибір місця, «сердитий» стан — що це, де вживати, які токени.

- [ ] **Step 1:** Зібрати компоненти й головну за прототипом і пунктами вище.
- [ ] **Step 2:** Історія і `AccidentSheet` на обох сторінках.
- [ ] **Step 3:** `npm run check` → 0 помилок, 0 попереджень; `npm test` → усе PASS.
- [ ] **Step 4: Перевірка в браузері** (локальний сервер розробки, вікно 430×932 і 440×956; безпечні зони імітувати `padding` 59 px зверху і 34 px знизу через DevTools або тимчасовий стиль). У стані «три комірки, один домашній запис сьогодні, перемикач увімкнений» має бути `document.scrollingElement.scrollHeight <= innerHeight` на обох розмірах. Пройти руками: запис прогулянки; увімкнути перемикач → обрати «диван» → «Нашкодила вдома» → перемикач вимкнувся, позначка з'явилась, «не пісяна» скинулась; змінити й видалити запис через позначку; те саме в історії; клавіатурою дійти до перемикача й місць.
- [ ] **Step 5:** Оновити `docs/design-system/README.md`.
- [ ] **Step 6:** Commit: `feat: home accidents UI and the one-screen home layout`.
