# Рутік: облік прогулянок — план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mobile-first web-застосунок, у якому двоє людей одним дотиком записують прогулянки собаки, бачать останню прогулянку й історію та отримують у Slack повідомлення й нагадування.

**Architecture:** Один SvelteKit-сервіс (adapter-node) з PostgreSQL. Уся логіка часу, слотів, прогнозу й текстів живе в чистих функціях у `src/lib/walks/` без доступу до бази й годинника; серверний шар (`src/lib/server/`) дає їм дані й виконує побічні дії (база, Slack, cron). Сторінки працюють через `load` і form actions.

**Tech Stack:** SvelteKit (Svelte 5), TypeScript, adapter-node, PostgreSQL 16, Drizzle ORM (драйвер `postgres`), Arctic (Google OAuth), node-cron, Vitest, Docker Compose, Caddy.

**Spec:** `docs/superpowers/specs/2026-12-11-rutik-walks-design.md`. Вигляд: `docs/design-system/README.md` і `docs/design-system/tokens.css`. Еталон поведінки й розмітки екранів: `docs/prototype/index.html` (чернетка; код із неї не переносити дослівно, але тексти, структуру екранів і CSS компонентів брати звідти).

## Global Constraints

- Мова інтерфейсу українська; тексти прямо в компонентах, без i18n.
- Кольори, відступи, радіуси, шрифти лише через `var(--назва)` з `docs/design-system/tokens.css`; hex-значень у компонентах немає. Тема одна, світла.
- Усе, на що натискають, має щонайменше 48px (`--tap-min`); головна кнопка 64px (`--tap-primary`).
- Час у базі в UTC (`timestamptz`); усі обчислення дня, слотів і показ часу в поясі з `TZ` (за замовчуванням `Europe/Kyiv`), не в поясі сервера чи браузера.
- Лічильники `pee_count` і `poo_count`: цілі 0–9; за замовчуванням у формі 💦 = 2, 💩 = 1.
- Змінні середовища та значення за замовчуванням: `SLOT_DEFAULTS=08:00,14:00,20:00`, `REMINDER_GRACE_MIN=30`, `QUIET_HOURS=22:00-07:00`, `MISSED_BUSINESS_SHIFT_MIN=60`, `MAX_WALK_INTERVAL_MIN=480`, `TZ=Europe/Kyiv`; без значень за замовчуванням: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_EMAILS` (`адреса=Ім'я,адреса=Ім'я`), `SLACK_WEBHOOK_URL`, `DATABASE_URL`, `ORIGIN`.
- Секретів у репозиторії немає: лише `.env.example` із заглушками на кшталт `<YOUR_GOOGLE_CLIENT_SECRET>`; `.env` у `.gitignore`.
- Запис прогулянки ніколи не залежить від Slack.
- TDD: тест, що падає, потім код. Коміт після кожної задачі.
- Точні тексти інтерфейсу: кнопка «Рутік вигуляна»; рядок «Малявка не пісяна X годин Y хвилин»; підтвердження «Записано о HH:MM»; у рядку прогулянки кнопка «Змінити»; меню профілю з кнопками «Історія» та «Вийти»; пагінація «Новіші» / «Давніші».

## Review Focus

1. **Переведення годинника в `Europe/Kyiv`.** У день переходу «собачий день» триває 23 або 25 годин; прогулянка о 03:30 у ніч переходу має потрапити в правильний день і слот, а «N з 3» не має зламатися. Тест у задачі 2.
2. **Slack зависає або повертає помилку.** Запит має обриватися за 5 секунд, робити одну повторну спробу і ніколи не кидати виняток; дія «Рутік вигуляна» відповідає одразу, не чекаючи Slack. Тести в задачах 6 і 7.
3. **Підроблені значення форми.** `pee=99`, `pee=-1`, `pee=abc`, порожній або майбутній час, `id` неіснуючої чи вже видаленої другою людиною прогулянки: відповідь 400 або 404 з повідомленням, без 500 і без запису. Тести в задачі 5 (репозиторій) і 7 (дії).
4. **Зіпсована або прострочена сесійна cookie; Google-акаунт із непідтвердженою поштою чи поштою поза списком.** Людина опиняється на `/login` або `/denied`, сесія не створюється, помилки 500 немає. Регістр літер у пошті не має значення. Тести в задачі 4.
5. **Порожня база й перший день.** Жодної прогулянки: головний екран показує «Ще не гуляли» і «Малявка ще не пісяла», прогноз бере стартові слоти, нагадування працює. Усі прогулянки з `pee_count = 0`: рядок «Малявка ще не пісяла». Тести в задачах 2, 3 і 7.

---

## Структура файлів

```
src/
  app.html                         lang="uk", шрифти Google, manifest
  hooks.server.ts                  сесія в locals, захист маршрутів, init: міграції + планувальник
  lib/
    walks/                         чисті функції, без бази й годинника
      types.ts                     Walk, Settings, Slot
      time.ts                      пояс, «собачий день», слоти, тихі години
      forecast.ts                  очікуваний час слота, наступна прогулянка, рішення про нагадування
      format.ts                    позначки, «N хв тому», «Малявка не пісяна…», тексти Slack
    server/
      config.ts                    розбір змінних середовища
      db/schema.ts, db/index.ts    Drizzle: таблиці та з'єднання
      auth/session.ts              токени й сесії
      auth/google.ts               клієнт Arctic, рішення про доступ
      walks/repo.ts                запити до walks і reminders_sent
      walks/actions.ts             спільні дії edit/delete для двох сторінок
      slack.ts                     відправка у webhook
      scheduler.ts                 cron-тик нагадувань
    components/                    Stepper, WalkRow, Sheet, EditSheet, ProfileMenu
  routes/
    +layout.svelte, +layout.server.ts
    +page.svelte, +page.server.ts            головний екран
    history/+page.svelte, +page.server.ts    історія
    login/+page.svelte
    login/google/+server.ts, login/google/callback/+server.ts
    logout/+server.ts
    denied/+page.svelte
drizzle/                           згенеровані міграції
static/rutik.gif                   анімований логотип (перейменований файл власника)
Dockerfile, docker-compose.yml, docker-compose.dev.yml, Caddyfile, .env.example, README.md
```

---

### Task 1: Каркас проєкту та конфігурація

**Files:**
- Create: каркас SvelteKit у корені, `.gitignore`, `.env.example`, `docker-compose.dev.yml`, `src/lib/server/config.ts`, `src/lib/walks/types.ts`
- Modify: `static/Gemini_Generated_Gif_xasocdxasocdxaso.gif` → `static/rutik.gif`; посилання на нього в `docs/prototype/index.html` (два місця) і згадка в `docs/design-system/README.md`
- Test: `src/lib/server/config.test.ts`

**Interfaces:**
- Produces (`src/lib/walks/types.ts`):
  ```ts
  export type Slot = 0 | 1 | 2;                       // ранок, день, вечір
  export const SLOT_NAMES = ['morning', 'day', 'evening'] as const;
  export type Walk = { id: number; walkedAt: Date; userId: number; peeCount: number; pooCount: number; createdAt: Date };
  export type Settings = {
    tz: string;
    slotDefaults: [number, number, number];           // хвилини від місцевої опівночі
    graceMin: number; shiftMin: number; maxIntervalMin: number;
    quiet: { startMin: number; endMin: number };      // 22:00-07:00 → 1320, 420
  };
  ```
- Produces (`src/lib/server/config.ts`):
  ```ts
  export type Config = { settings: Settings; allowed: Map<string, string | null>;   // пошта малими літерами → ім'я або null
    googleClientId: string; googleClientSecret: string; slackWebhookUrl: string; databaseUrl: string; origin: string };
  export function parseConfig(env: Record<string, string | undefined>): Config;     // кидає Error з назвою змінної
  export const config: Config;                                                     // parseConfig(process.env), ліниво при першому зверненні
  ```

- [ ] **Step 1: Ініціалізувати репозиторій і каркас.** `git init`; створити мінімальний SvelteKit-проєкт із TypeScript у тимчасовій теці (`npx sv create <tmp> --template minimal --types ts --no-add-ons --install npm`; якщо прапорці інші, дивитися `npx sv create --help`) і перенести файли в корінь, не чіпаючи `docs/` і `static/`. Встановити `@sveltejs/adapter-node`, `vitest`; у `svelte.config.js` поставити adapter-node. Скрипти в `package.json`: `dev`, `build`, `check`, `test:unit` (`vitest run --exclude '**/*.db.test.ts'`), `test:db` (`vitest run --no-file-parallelism .db.test.ts`).
- [ ] **Step 2: Службові файли.** `.gitignore` (`node_modules`, `.svelte-kit`, `build`, `.env`, `.idea`, `*.iml`); `.env.example` з усіма змінними з Global Constraints і заглушками в кутових дужках; `docker-compose.dev.yml` з одним сервісом `db` (postgres:16, порт 5432, користувач/пароль/база `rutik`, том), у якому скрипт ініціалізації створює ще базу `rutik_test`.
- [ ] **Step 3: Логотип.** `git mv` файл GIF у `static/rutik.gif`; оновити шлях у прототипі та назву файлу в описі дизайн-системи.
- [ ] **Step 4: Тест конфігурації, що падає** (`config.test.ts`):
  ```ts
  const base = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', SLACK_WEBHOOK_URL: 'https://hooks.example/x',
    DATABASE_URL: 'postgres://x', ORIGIN: 'https://rutik.example', ALLOWED_EMAILS: 'A@x.com=Юрій, b@x.com' };
  test('defaults', () => { const c = parseConfig(base);
    expect(c.settings).toEqual({ tz: 'Europe/Kyiv', slotDefaults: [480, 840, 1200], graceMin: 30, shiftMin: 60,
      maxIntervalMin: 480, quiet: { startMin: 1320, endMin: 420 } }); });
  test('allowed emails are lowercased, name optional', () => { const c = parseConfig(base);
    expect(c.allowed.get('a@x.com')).toBe('Юрій'); expect(c.allowed.get('b@x.com')).toBeNull(); });
  test('overrides', () => { const c = parseConfig({ ...base, SLOT_DEFAULTS: '07:30,13:00,21:15', MAX_WALK_INTERVAL_MIN: '360', QUIET_HOURS: '23:00-06:30' });
    expect(c.settings.slotDefaults).toEqual([450, 780, 1275]); expect(c.settings.maxIntervalMin).toBe(360);
    expect(c.settings.quiet).toEqual({ startMin: 1380, endMin: 390 }); });
  test.each(['GOOGLE_CLIENT_ID', 'ALLOWED_EMAILS', 'DATABASE_URL'])('missing %s throws naming it', (k) => {
    expect(() => parseConfig({ ...base, [k]: undefined })).toThrow(k); });
  test.each([['SLOT_DEFAULTS', '14:00,08:00,20:00'], ['SLOT_DEFAULTS', '8,14'], ['REMINDER_GRACE_MIN', 'abc'], ['MAX_WALK_INTERVAL_MIN', '0']])(
    'invalid %s=%s throws naming it', (k, v) => { expect(() => parseConfig({ ...base, [k]: v })).toThrow(k); });
  ```
- [ ] **Step 5:** `npm run test:unit` → FAIL (немає `parseConfig`).
- [ ] **Step 6: Реалізувати `types.ts` і `config.ts`.** Слоти мають зростати; числові значення додатні цілі.
- [ ] **Step 7:** `npm run test:unit` → PASS; `npm run check` → без помилок.
- [ ] **Step 8: Коміт** `chore: scaffold SvelteKit app and env config` (разом із наявними `docs/`).

---

### Task 2: Час, «собачий день» і слоти

**Files:**
- Create: `src/lib/walks/time.ts`
- Test: `src/lib/walks/time.test.ts`

**Interfaces:**
- Consumes: `Settings`, `Slot` з задачі 1.
- Produces:
  ```ts
  export function localParts(ts: Date, tz: string): { y: number; m: number; d: number; h: number; min: number };
  export function localToUtc(y: number, m: number, d: number, h: number, min: number, tz: string): Date;
  export function fmtTime(ts: Date, tz: string): string;                 // 'HH:MM'
  export function dayStartMin(s: Settings): number;                      // середина між вечірнім і ранковим слотом; 120 для стартових
  export function dogDate(ts: Date, s: Settings): string;                // 'YYYY-MM-DD' дня, до якого належить момент
  export function dogDayStart(date: string, s: Settings): Date;          // UTC-момент початку цього дня (02:00 місцевого)
  export function addDays(date: string, n: number): string;
  export function minutesIntoDogDay(ts: Date, s: Settings): number;      // хвилини від місцевої опівночі дати dogDate; 00:30 наступної доби → 1470
  export function slotOf(ts: Date, s: Settings): Slot;                   // межі посередині між стартовими значеннями
  export function atDogDayMinutes(date: string, minutes: number, s: Settings): Date;   // обернене до minutesIntoDogDay
  export function isQuiet(ts: Date, s: Settings): boolean;
  export function parseLocalInput(value: string, tz: string): Date | null;  // 'YYYY-MM-DDTHH:MM' з <input type=datetime-local> як час у tz
  export function toLocalInput(ts: Date, tz: string): string;
  ```

- [ ] **Step 1: Тести, що падають.** `const S` — налаштування за замовчуванням із задачі 1; `k = (iso) => localToUtc(...)` для часу в Києві.
  ```ts
  test('dog day starts at 02:00', () => {
    expect(dayStartMin(S)).toBe(120);
    expect(dogDate(k('2026-12-11T01:59'), S)).toBe('2026-12-10');
    expect(dogDate(k('2026-12-11T02:00'), S)).toBe('2026-12-11'); });
  test('slots: boundaries 02:00, 11:00, 17:00', () => {
    expect(slotOf(k('2026-12-11T10:59'), S)).toBe(0); expect(slotOf(k('2026-12-11T11:00'), S)).toBe(1);
    expect(slotOf(k('2026-12-11T16:59'), S)).toBe(1); expect(slotOf(k('2026-12-11T17:00'), S)).toBe(2);
    expect(slotOf(k('2026-12-12T00:30'), S)).toBe(2); });
  test('minutes into dog day pass midnight', () => {
    expect(minutesIntoDogDay(k('2026-12-11T14:10'), S)).toBe(850);
    expect(minutesIntoDogDay(k('2026-12-12T00:30'), S)).toBe(1470);
    expect(atDogDayMinutes('2026-12-11', 1470, S)).toEqual(k('2026-12-12T00:30')); });
  test('quiet hours wrap midnight', () => {
    expect(isQuiet(k('2026-12-11T22:00'), S)).toBe(true); expect(isQuiet(k('2026-12-11T06:59'), S)).toBe(true);
    expect(isQuiet(k('2026-12-11T07:00'), S)).toBe(false); expect(isQuiet(k('2026-12-11T21:59'), S)).toBe(false); });
  test('local input round trip is in Kyiv time, not server time', () => {
    expect(parseLocalInput('2026-07-01T14:10', 'Europe/Kyiv')!.toISOString()).toBe('2026-07-01T11:10:00.000Z');
    expect(toLocalInput(new Date('2026-12-11T12:10:00Z'), 'Europe/Kyiv')).toBe('2026-12-11T14:10');
    expect(parseLocalInput('garbage', 'Europe/Kyiv')).toBeNull(); });
  // Review Focus 1: переведення годинника (2026: 29 березня 03:00→04:00, 25 жовтня 04:00→03:00)
  test('DST spring forward', () => {
    expect(dogDate(k('2026-03-29T04:30'), S)).toBe('2026-03-29'); expect(slotOf(k('2026-03-29T04:30'), S)).toBe(0);
    expect(atDogDayMinutes('2026-03-29', 480, S)).toEqual(k('2026-03-29T08:00')); });
  test('DST fall back', () => {
    expect(dogDate(k('2026-10-25T08:00'), S)).toBe('2026-10-25'); expect(minutesIntoDogDay(k('2026-10-25T08:00'), S)).toBe(480);
    expect(dogDate(new Date('2026-10-25T00:30:00Z'), S)).toBe('2026-10-25'); });
  ```
- [ ] **Step 2:** `npx vitest run src/lib/walks/time.test.ts` → FAIL.
- [ ] **Step 3: Реалізувати `time.ts`** на `Intl.DateTimeFormat` з `timeZone` (без бібліотек дат). `minutesIntoDogDay` рахувати з місцевих години й хвилини (плюс 1440, якщо місцева дата на день пізніша за `dogDate`), а не з різниці мілісекунд, щоб переведення годинника не зсувало значення.
- [ ] **Step 4:** той самий запуск → PASS.
- [ ] **Step 5: Коміт** `feat: time zone, dog day and slot helpers`.

---

### Task 3: Прогноз, рішення про нагадування і тексти

**Files:**
- Create: `src/lib/walks/forecast.ts`, `src/lib/walks/format.ts`
- Test: `src/lib/walks/forecast.test.ts`, `src/lib/walks/format.test.ts`

**Interfaces:**
- Consumes: усе з задач 1–2.
- Produces (`forecast.ts`):
  ```ts
  export function expectedSlotMinutes(slot: Slot, walks: Walk[], now: Date, s: Settings): number;
  export function nextWalk(walks: Walk[], now: Date, s: Settings): { at: Date; slot: Slot; dogDate: string };
  export function decideReminder(walks: Walk[], sentKeys: Set<string>, now: Date, s: Settings):
    { key: string; dogDate: string; slot: Slot; send: boolean } | null;   // key = `${dogDate}:${slot}`
  ```
- Produces (`format.ts`):
  ```ts
  export function marks(w: { peeCount: number; pooCount: number }): string;        // '💦💦 💩', '' якщо нічого
  export function marksText(w: { peeCount: number; pooCount: number }): string;    // для Slack і панелі
  export function marksLabel(w: { peeCount: number; pooCount: number }): string;   // 'пісь: 2, как: 1'
  export function sinceText(ms: number): string;                                   // '4 години 20 хвилин'
  export function ago(ts: Date, now: Date, s: Settings): string;
  export function dayTitle(dogDate: string, now: Date, s: Settings): string;       // 'Сьогодні' | 'Вчора' | 'четвер, 10 грудня'
  export function slackWalkText(w: Walk, userName: string, s: Settings): string;
  export function slackReminderText(last: Walk | null, now: Date, s: Settings): string;
  ```

Алгоритм `nextWalk` (сигнатура й тести його не визначають повністю):

1. `exp[i] = expectedSlotMinutes(i, …)`: медіана `minutesIntoDogDay` першої прогулянки слота `i` за кожен із 14 «собачих днів» перед сьогоднішнім; якщо таких днів менше 5, `s.slotDefaults[i]`. Медіана парної кількості — середнє двох середніх, округлене.
2. Серед сьогоднішніх прогулянок знайти найпізніший зайнятий слот `lastSlot` (−1, якщо їх немає). Перебрати `i` від `lastSlot + 1` до 2: пропустити слот, у якому вже є прогулянка; пропустити слот `i < 2`, якщо `minutesIntoDogDay(now) >= exp[i + 1]`; перший, що лишився, обрати. Якщо жоден не лишився: слот 0 завтрашнього «собачого дня».
3. `at = atDogDayMinutes(dogDate, exp[slot])`.
4. Якщо в останньої за часом прогулянки `peeCount === 0` або `pooCount === 0`: `at = min(at, max(at − shiftMin, last.walkedAt + 2 год))`.
5. `cap = last.walkedAt + maxIntervalMin`; якщо `cap < at` і `!isQuiet(cap)`: `at = cap`.

`decideReminder`: `n = nextWalk(…)`, `due = n.at + graceMin`. Якщо `now < due` або ключ уже в `sentKeys`: `null`. Інакше `{ …, send: !isQuiet(due) }` (ключ записується в базу і при `send: false`, щоб нагадування не пішло після тихих годин).

- [ ] **Step 1: Тести прогнозу, що падають.** Допоміжні `w(iso, pee = 2, poo = 1)` створює `Walk` за київським часом; `history(days)` дає по три прогулянки о 07:45, 14:10, 20:10 на кожен із `days` попередніх днів.
  ```ts
  const now = k('2026-12-11T16:30');
  test('no walks at all: defaults, next is the slot not yet missed', () => {
    expect(expectedSlotMinutes(0, [], now, S)).toBe(480);
    expect(nextWalk([], now, S)).toMatchObject({ slot: 1, dogDate: '2026-12-11', at: k('2026-12-11T14:00') }); });
  test('fewer than 5 days of history: defaults', () => { expect(expectedSlotMinutes(2, history(4), now, S)).toBe(1200); });
  test('5+ days: median of first walk per slot per day', () => {
    expect(expectedSlotMinutes(0, history(10), now, S)).toBe(465); expect(expectedSlotMinutes(2, history(10), now, S)).toBe(1210); });
  test('after morning and day walks next is evening', () => {
    const ws = [...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10')];
    expect(nextWalk(ws, now, S)).toMatchObject({ slot: 2, at: k('2026-12-11T20:10') }); });
  test('all three done: tomorrow morning', () => {
    const ws = [...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10'), w('2026-12-11T15:00'), w('2026-12-11T20:00')];
    expect(nextWalk(ws, k('2026-12-11T21:00'), S)).toMatchObject({ slot: 0, dogDate: '2026-12-12', at: k('2026-12-12T07:45') }); });
  test('missed slot rolls forward when the next slot time arrives', () => {
    const ws = history(10);
    expect(nextWalk(ws, k('2026-12-11T14:09'), S).slot).toBe(0); expect(nextWalk(ws, k('2026-12-11T14:10'), S).slot).toBe(1); });
  test('walk without poo shifts next 60 min earlier, not closer than 2h', () => {
    expect(nextWalk([...history(10), w('2026-12-11T14:10', 2, 0)], now, S).at).toEqual(k('2026-12-11T19:10'));
    expect(nextWalk([...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10'), w('2026-12-11T18:00', 0, 1)],
      k('2026-12-11T18:05'), S)).toMatchObject({ slot: 0, dogDate: '2026-12-12' }); });
  test('max interval caps the wait, except when the cap falls in quiet hours', () => {
    const short = { ...S, maxIntervalMin: 180 };
    expect(nextWalk([...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10')], now, short).at).toEqual(k('2026-12-11T17:10'));
    expect(nextWalk([...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10'), w('2026-12-11T20:10')],
      k('2026-12-11T21:00'), short).at).toEqual(k('2026-12-12T07:45')); });
  test('reminder: 30 min after expected, once, silent in quiet hours', () => {
    const ws = [...history(10), w('2026-12-11T07:45'), w('2026-12-11T14:10')];
    expect(decideReminder(ws, new Set(), k('2026-12-11T20:39'), S)).toBeNull();
    expect(decideReminder(ws, new Set(), k('2026-12-11T20:40'), S)).toMatchObject({ key: '2026-12-11:2', send: true });
    expect(decideReminder(ws, new Set(['2026-12-11:2']), k('2026-12-11T20:45'), S)).toBeNull();
    const lateEvening = { ...S, slotDefaults: [480, 840, 1300] as [number, number, number] };   // 21:40 + 30 хв = 22:10, тихі години
    expect(decideReminder([w('2026-12-11T07:45'), w('2026-12-11T14:10')], new Set(), k('2026-12-11T22:10'), lateEvening))
      .toMatchObject({ send: false }); });
  test('reminder works with an empty database', () => {
    expect(decideReminder([], new Set(), k('2026-12-11T08:30'), S)).toMatchObject({ key: '2026-12-11:0', send: true }); });
  ```
- [ ] **Step 2: Тести текстів, що падають.**
  ```ts
  test('marks repeat emoji', () => {
    expect(marks({ peeCount: 2, pooCount: 1 })).toBe('💦💦 💩'); expect(marks({ peeCount: 0, pooCount: 3 })).toBe('💩💩💩');
    expect(marks({ peeCount: 0, pooCount: 0 })).toBe(''); });
  test('marksText names what is missing', () => {
    expect(marksText({ peeCount: 2, pooCount: 1 })).toBe('💦💦 💩'); expect(marksText({ peeCount: 3, pooCount: 0 })).toBe('💦💦💦, без 💩');
    expect(marksText({ peeCount: 0, pooCount: 1 })).toBe('💩, без 💦'); expect(marksText({ peeCount: 0, pooCount: 0 })).toBe('без 💦 і 💩'); });
  test('marksLabel', () => { expect(marksLabel({ peeCount: 2, pooCount: 1 })).toBe('пісь: 2, как: 1'); });
  test.each([[1, '1 хвилину'], [2, '2 хвилини'], [5, '5 хвилин'], [11, '11 хвилин'], [21, '21 хвилину'], [59, '59 хвилин'],
    [60, '1 годину 0 хвилин'], [61, '1 годину 1 хвилину'], [125, '2 години 5 хвилин'], [395, '6 годин 35 хвилин'], [1261, '21 годину 1 хвилину'], [0, '0 хвилин']])(
    'sinceText %i min', (m, text) => { expect(sinceText(m * 60000)).toBe(text); });
  test('ago', () => {
    const now = k('2026-12-11T16:30');
    expect(ago(k('2026-12-11T16:30'), now, S)).toBe('щойно'); expect(ago(k('2026-12-11T16:05'), now, S)).toBe('25 хв тому');
    expect(ago(k('2026-12-11T12:10'), now, S)).toBe('4 год тому'); expect(ago(k('2026-12-10T14:10'), now, S)).toBe('вчора о 14:10'); });
  test('dayTitle', () => {
    const now = k('2026-12-11T16:30');
    expect(dayTitle('2026-12-11', now, S)).toBe('Сьогодні'); expect(dayTitle('2026-12-10', now, S)).toBe('Вчора');
    expect(dayTitle('2026-12-09', now, S)).toBe('середа, 9 грудня'); });
  test('slack texts', () => {
    expect(slackWalkText(w('2026-12-11T14:10', 2, 1), 'Юрій', S)).toBe('🐕 Рутіка вигуляно о 14:10 · Юрій · 💦💦 💩');
    expect(slackWalkText(w('2026-12-11T14:10', 1, 0), 'Олена', S)).toBe('🐕 Рутіка вигуляно о 14:10 · Олена · 💦, без 💩');
    expect(slackReminderText(w('2026-12-11T14:10'), k('2026-12-11T20:40'), S)).toBe('⏰ Час вигуляти Рутіка. Остання прогулянка була о 14:10 (6 год тому).');
    expect(slackReminderText(null, k('2026-12-11T08:30'), S)).toBe('⏰ Час вигуляти Рутіка.'); });
  ```
  `ago` для давнішого за вчора: `dayTitle` малими літерами + ` о HH:MM`.
- [ ] **Step 3:** `npx vitest run src/lib/walks` → FAIL.
- [ ] **Step 4: Реалізувати `forecast.ts` і `format.ts`.**
- [ ] **Step 5:** `npx vitest run src/lib/walks` → PASS.
- [ ] **Step 6: Коміт** `feat: walk forecast, reminder decision and texts`.

---

### Task 4: База, сесії та вхід через Google

**Files:**
- Create: `src/lib/server/db/schema.ts`, `src/lib/server/db/index.ts`, `drizzle.config.ts`, `drizzle/*` (згенеровано), `src/lib/server/auth/session.ts`, `src/lib/server/auth/google.ts`, `src/hooks.server.ts`, `src/app.d.ts`, `src/routes/login/+page.svelte`, `src/routes/login/google/+server.ts`, `src/routes/login/google/callback/+server.ts`, `src/routes/logout/+server.ts`, `src/routes/denied/+page.svelte`, `src/routes/+layout.svelte`, `src/routes/+layout.server.ts`, `src/app.html`, `test/db.ts`
- Test: `src/lib/server/auth/google.test.ts`, `src/lib/server/auth/session.db.test.ts`

**Interfaces:**
- Consumes: `config` із задачі 1.
- Produces (`schema.ts`): таблиці `users` (id serial, email унікальний, googleSub, displayName, pictureUrl nullable, createdAt), `sessions` (id text PK = sha256 токена в hex, userId, expiresAt), `walks` (id serial, walkedAt timestamptz з індексом, userId, peeCount smallint, pooCount smallint з перевіркою 0–9, createdAt, updatedAt), `remindersSent` (localDate date, slot text, sentAt; PK (localDate, slot)). `db/index.ts`: `export const db` і `export async function migrate(): Promise<void>`.
- Produces (`auth/session.ts`):
  ```ts
  export const SESSION_COOKIE = 'rutik_session';
  export type SessionUser = { id: number; email: string; displayName: string; pictureUrl: string | null };
  export async function createSession(userId: number, now?: Date): Promise<{ token: string; expiresAt: Date }>;   // 90 днів
  export async function validateSession(token: string | undefined, now?: Date): Promise<SessionUser | null>;       // подовжує до 90 днів, якщо лишилося менше 60
  export async function deleteSession(token: string): Promise<void>;
  ```
- Produces (`auth/google.ts`):
  ```ts
  export type GoogleClaims = { sub: string; email?: string; email_verified?: boolean; given_name?: string; picture?: string };
  export function decideAccess(claims: GoogleClaims, allowed: Map<string, string | null>):
    { ok: true; email: string; displayName: string; pictureUrl: string | null } | { ok: false };
  export async function upsertUser(a: { email: string; googleSub: string; displayName: string; pictureUrl: string | null }): Promise<number>;
  ```
- Produces: `event.locals.user: SessionUser | null`; `+layout.server.ts` віддає `{ user }`. `test/db.ts`: `export async function resetDb(): Promise<void>` (міграції + `TRUNCATE … RESTART IDENTITY CASCADE`) для тестів `*.db.test.ts`, які беруть базу з `DATABASE_URL_TEST`.

- [ ] **Step 1: Схема й міграція.** Встановити `drizzle-orm`, `postgres`, `drizzle-kit`, `arctic`. Написати `schema.ts`, `drizzle.config.ts`; `npx drizzle-kit generate` → файл у `drizzle/`. `migrate()` застосовує теку `drizzle/` мігратором Drizzle.
- [ ] **Step 2: Тест рішення про доступ, що падає** (`google.test.ts`):
  ```ts
  const allowed = new Map([['yuriy@example.com', 'Юрій'], ['olena@example.com', null]]);
  test('allowed email gets configured name', () => {
    expect(decideAccess({ sub: '1', email: 'Yuriy@Example.com', email_verified: true, given_name: 'Yurii', picture: 'https://p/1' }, allowed))
      .toEqual({ ok: true, email: 'yuriy@example.com', displayName: 'Юрій', pictureUrl: 'https://p/1' }); });
  test('no configured name falls back to given_name, then to the email local part', () => {
    expect(decideAccess({ sub: '2', email: 'olena@example.com', email_verified: true, given_name: 'Olena' }, allowed)).toMatchObject({ displayName: 'Olena', pictureUrl: null });
    expect(decideAccess({ sub: '2', email: 'olena@example.com', email_verified: true }, allowed)).toMatchObject({ displayName: 'olena' }); });
  test.each([[{ sub: '3', email: 'stranger@example.com', email_verified: true }], [{ sub: '1', email: 'yuriy@example.com', email_verified: false }],
    [{ sub: '1', email: 'yuriy@example.com' }], [{ sub: '4' }]])('denied: %j', (claims) => { expect(decideAccess(claims, allowed)).toEqual({ ok: false }); });
  ```
- [ ] **Step 3: Тест сесій, що падає** (`session.db.test.ts`, перед кожним `resetDb()` і один користувач):
  ```ts
  test('create then validate returns the user; raw token is not stored', async () => {
    const { token } = await createSession(userId); expect(await validateSession(token)).toMatchObject({ id: userId });
    const rows = await db.select().from(sessions); expect(rows[0].id).not.toBe(token); expect(rows[0].id).toHaveLength(64); });
  test.each([undefined, '', 'garbage', 'a'.repeat(500)])('bad token %j is null, not an error', async (t) => { expect(await validateSession(t)).toBeNull(); });
  test('expired session is null and removed', async () => {
    const t0 = new Date('2026-01-01T00:00:00Z'); const { token } = await createSession(userId, t0);
    expect(await validateSession(token, new Date('2026-04-02T00:00:00Z'))).toBeNull(); expect(await db.select().from(sessions)).toHaveLength(0); });
  test('session is extended when under 60 days remain', async () => {
    const t0 = new Date('2026-01-01T00:00:00Z'); const { token } = await createSession(userId, t0);
    await validateSession(token, new Date('2026-02-15T00:00:00Z'));
    expect((await db.select().from(sessions))[0].expiresAt).toEqual(new Date('2026-05-16T00:00:00Z')); });
  test('deleteSession logs out', async () => { const { token } = await createSession(userId); await deleteSession(token); expect(await validateSession(token)).toBeNull(); });
  ```
- [ ] **Step 4:** `docker compose -f docker-compose.dev.yml up -d`; `npm run test:unit && npm run test:db` → FAIL.
- [ ] **Step 5: Реалізувати `google.ts`, `session.ts`, `test/db.ts`.** Токен: 32 випадкові байти в base64url; у базі sha256 у hex.
- [ ] **Step 6: Маршрути входу.**
  - `GET /login/google`: створити `state` і PKCE-верифікатор (Arctic), покласти обидва в httpOnly-cookie на 10 хвилин, редирект на адресу Google зі scope `openid email profile`. Redirect URI: `${config.origin}/login/google/callback`.
  - `GET /login/google/callback`: перевірити `state`; обміняти код; розкодувати ID-токен; `decideAccess`. Відмова → редирект на `/denied` без сесії. Успіх → `upsertUser`, `createSession`, cookie `rutik_session` (httpOnly, Secure, SameSite=Lax, path `/`, строк із сесії) → редирект на `/`. Невідповідний `state`, відсутній код або помилка обміну → редирект на `/login`, не 500.
  - `POST /logout`: `deleteSession`, стерти cookie, редирект на `/login`.
  - `hooks.server.ts` `handle`: `locals.user = await validateSession(cookie)`; без користувача всі шляхи, крім `/login*` і `/denied`, редиректять на `/login`; з користувачем `/login` редиректить на `/`.
- [ ] **Step 7: Сторінки.** `app.html`: `lang="uk"`, шрифти Unbounded 600/700 і Golos Text 400/500/600 з Google Fonts, `viewport-fit=cover`. `+layout.svelte`: імпорт `docs/design-system/tokens.css`, тло `--ground`, одна колонка до 480px з полями `--space-4`. `/login`: `static/rutik.gif` на всю ширину і посилання-кнопка «Увійти через Google» на `/login/google`, більше нічого. `/denied`: заголовок «Доступу немає», текст «Цей акаунт Google не має доступу до застосунку. Увійдіть акаунтом, який додали власники.», кнопка «Обрати інший акаунт» на `/login`. Розмітку й стилі кнопок брати з прототипу.
- [ ] **Step 8:** `npm run test:unit && npm run test:db` → PASS; `npm run check` → без помилок. Вручну: `npm run dev` без cookie відкриває `/login`; `/` редиректить на `/login`.
- [ ] **Step 9: Коміт** `feat: database schema, sessions and Google sign-in`.

---

### Task 5: Репозиторій прогулянок

**Files:**
- Create: `src/lib/server/walks/repo.ts`
- Test: `src/lib/server/walks/repo.db.test.ts`

**Interfaces:**
- Consumes: `db`, схема, `resetDb` (задача 4); `Walk`, `Settings`, `dogDate`, `dogDayStart`, `addDays` (задачі 1–2).
- Produces:
  ```ts
  export type WalkRow = Walk & { userName: string };
  export class WalkInputError extends Error {}                          // недопустимі значення → 400
  export function validateCounts(pee: unknown, poo: unknown): { peeCount: number; pooCount: number };   // цілі 0–9, інакше WalkInputError
  export async function createWalk(a: { userId: number; peeCount: number; pooCount: number; now: Date }): Promise<{ walk: Walk; created: boolean }>;
  export async function updateWalk(id: number, a: { walkedAt: Date; peeCount: number; pooCount: number; now: Date }): Promise<boolean>;   // false, якщо запису немає
  export async function deleteWalk(id: number): Promise<boolean>;
  export async function recentWalks(now: Date, s: Settings): Promise<WalkRow[]>;      // від початку «собачого дня» 15 днів тому, за зростанням часу
  export async function lastPeeAt(): Promise<Date | null>;                            // остання прогулянка з pee_count > 0
  export async function historyPage(page: number, s: Settings): Promise<{ days: { dogDate: string; walks: WalkRow[] }[]; page: number; pages: number }>;
  export async function sentReminderKeys(dogDates: string[]): Promise<Set<string>>;   // `${dogDate}:${slot}`
  export async function markReminderSent(dogDate: string, slot: Slot, now: Date): Promise<boolean>;   // false, якщо ключ уже був
  ```
  `createWalk`: якщо в цього користувача є запис із `created_at` за останні 60 секунд до `now`, повернути його з `created: false`. `updateWalk`: `walkedAt` пізніше за `now` + 1 хвилина → `WalkInputError`. `historyPage`: 7 «собачих днів», у яких є прогулянки, на сторінку, від найновіших; прогулянки в дні від найновіших; `page` поза межами притискається до найближчої наявної; порожня база → `{ days: [], page: 0, pages: 1 }`. `markReminderSent` через `ON CONFLICT DO NOTHING`.

- [ ] **Step 1: Тести, що падають** (перед кожним `resetDb()` і два користувачі `u1`, `u2`):
  ```ts
  test.each([[2, 1, { peeCount: 2, pooCount: 1 }], ['0', '9', { peeCount: 0, pooCount: 9 }]])('validateCounts ok %j %j', (a, b, out) => { expect(validateCounts(a, b)).toEqual(out); });
  test.each([[99, 1], [-1, 1], ['abc', 1], [1.5, 1], [null, 1], [1, 10], ['', 1]])('validateCounts rejects %j %j', (a, b) => { expect(() => validateCounts(a, b)).toThrow(WalkInputError); });
  test('createWalk stores now; second tap within 60s returns the first', async () => {
    const t = new Date('2026-12-11T12:10:00Z');
    const a = await createWalk({ userId: u1, peeCount: 2, pooCount: 1, now: t }); expect(a.created).toBe(true); expect(a.walk.walkedAt).toEqual(t);
    const b = await createWalk({ userId: u1, peeCount: 2, pooCount: 1, now: new Date(t.getTime() + 59_000) }); expect(b).toMatchObject({ created: false, walk: { id: a.walk.id } });
    expect((await createWalk({ userId: u2, peeCount: 1, pooCount: 0, now: new Date(t.getTime() + 5_000) })).created).toBe(true);
    expect((await createWalk({ userId: u1, peeCount: 2, pooCount: 1, now: new Date(t.getTime() + 61_000) })).created).toBe(true); });
  test('updateWalk edits; missing id is false; future time is rejected', async () => {
    const now = new Date('2026-12-11T12:10:00Z'); const { walk } = await createWalk({ userId: u1, peeCount: 2, pooCount: 1, now });
    expect(await updateWalk(walk.id, { walkedAt: new Date('2026-12-11T10:00:00Z'), peeCount: 3, pooCount: 0, now })).toBe(true);
    expect(await updateWalk(99999, { walkedAt: now, peeCount: 1, pooCount: 1, now })).toBe(false);
    await expect(updateWalk(walk.id, { walkedAt: new Date('2026-12-11T13:00:00Z'), peeCount: 1, pooCount: 1, now })).rejects.toThrow(WalkInputError); });
  test('deleteWalk: true then false', async () => { const { walk } = await createWalk({ userId: u1, peeCount: 2, pooCount: 1, now: new Date() });
    expect(await deleteWalk(walk.id)).toBe(true); expect(await deleteWalk(walk.id)).toBe(false); });
  test('lastPeeAt ignores walks without pee; null on empty', async () => {
    expect(await lastPeeAt()).toBeNull();
    await createWalk({ userId: u1, peeCount: 1, pooCount: 1, now: new Date('2026-12-11T08:00:00Z') });
    await createWalk({ userId: u1, peeCount: 0, pooCount: 1, now: new Date('2026-12-11T12:00:00Z') });
    expect(await lastPeeAt()).toEqual(new Date('2026-12-11T08:00:00Z')); });
  test('historyPage: 7 dog days per page, newest first, 00:30 walk belongs to the previous day', async () => {
    // 9 днів по одній прогулянці о 12:00 Києва, плюс прогулянка 2026-12-12T00:30 Києва
    const p0 = await historyPage(0, S); expect(p0.pages).toBe(2); expect(p0.days).toHaveLength(7);
    expect(p0.days[0].dogDate).toBe('2026-12-11'); expect(p0.days[0].walks).toHaveLength(2); expect(p0.days[0].walks[0].userName).toBe('Юрій');
    expect((await historyPage(1, S)).days).toHaveLength(2); expect((await historyPage(7, S)).page).toBe(1); expect((await historyPage(-3, S)).page).toBe(0); });
  test('historyPage on empty database', async () => { expect(await historyPage(0, S)).toEqual({ days: [], page: 0, pages: 1 }); });
  test('reminder keys: first mark wins', async () => {
    expect(await markReminderSent('2026-12-11', 2, new Date())).toBe(true); expect(await markReminderSent('2026-12-11', 2, new Date())).toBe(false);
    expect(await sentReminderKeys(['2026-12-11', '2026-12-12'])).toEqual(new Set(['2026-12-11:2'])); });
  ```
- [ ] **Step 2:** `npm run test:db` → FAIL.
- [ ] **Step 3: Реалізувати `repo.ts`.** Групування за «собачим днем» у `historyPage` робити в коді через `dogDate()` над вибіркою за потрібний проміжок дат, а межі сторінки визначати запитом різних дат `(walked_at AT TIME ZONE tz − interval хвилин початку дня)::date`.
- [ ] **Step 4:** `npm run test:db` → PASS.
- [ ] **Step 5: Коміт** `feat: walks repository`.

---

### Task 6: Відправка в Slack

**Files:**
- Create: `src/lib/server/slack.ts`
- Test: `src/lib/server/slack.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export async function sendSlack(text: string, opts?: { url?: string; fetchFn?: typeof fetch; timeoutMs?: number }): Promise<boolean>;
  ```
  POST JSON `{ text }` на `opts.url ?? config.slackWebhookUrl`; обрив за `timeoutMs` (за замовчуванням 5000) через `AbortSignal.timeout`; при не-2xx, помилці мережі чи обриві одна повторна спроба; ніколи не кидає; після двох невдач `console.error` без адреси webhook у тексті й `false`.

- [ ] **Step 1: Тести, що падають** (`fetchFn` — `vi.fn`):
  ```ts
  test('posts JSON once on success', async () => { const f = vi.fn().mockResolvedValue(new Response('ok'));
    expect(await sendSlack('hi', { url: 'https://h/x', fetchFn: f })).toBe(true); expect(f).toHaveBeenCalledTimes(1);
    expect(JSON.parse(f.mock.calls[0][1].body)).toEqual({ text: 'hi' }); });
  test('retries once after a 500, then succeeds', async () => { const f = vi.fn().mockResolvedValueOnce(new Response('', { status: 500 })).mockResolvedValue(new Response('ok'));
    expect(await sendSlack('hi', { url: 'https://h/x', fetchFn: f })).toBe(true); expect(f).toHaveBeenCalledTimes(2); });
  test('two failures: false, no throw, webhook url not logged', async () => { const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const f = vi.fn().mockRejectedValue(new Error('network down'));
    expect(await sendSlack('hi', { url: 'https://h/secret-path', fetchFn: f })).toBe(false); expect(f).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(err.mock.calls)).not.toContain('secret-path'); });
  test('hanging request is aborted by the timeout', async () => {
    const f = vi.fn((_u, init) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))));
    expect(await sendSlack('hi', { url: 'https://h/x', fetchFn: f as never, timeoutMs: 20 })).toBe(false); expect(f).toHaveBeenCalledTimes(2); });
  ```
- [ ] **Step 2:** `npx vitest run src/lib/server/slack.test.ts` → FAIL.
- [ ] **Step 3: Реалізувати `sendSlack`.**
- [ ] **Step 4:** той самий запуск → PASS.
- [ ] **Step 5: Коміт** `feat: Slack webhook sender`.

---

### Task 7: Головний екран

**Files:**
- Create: `src/routes/+page.server.ts`, `src/routes/+page.svelte`, `src/lib/server/walks/actions.ts`, `src/lib/components/Stepper.svelte`, `WalkRow.svelte`, `Sheet.svelte`, `EditSheet.svelte`, `ProfileMenu.svelte`
- Test: `src/routes/page.server.db.test.ts`, `src/lib/server/walks/actions.db.test.ts`

**Interfaces:**
- Consumes: `repo.ts` (задача 5), `nextWalk`, `format.ts` (задача 3), `time.ts` (задача 2), `sendSlack` (задача 6), `locals.user` (задача 4).
- Produces (`actions.ts`, спільне для головного екрана й історії):
  ```ts
  export async function editWalkAction(form: FormData, now: Date): Promise<{ ok: true } | ActionFailure<{ message: string }>>;    // поля id, walkedAt (datetime-local у поясі TZ), pee, poo
  export async function deleteWalkAction(form: FormData): Promise<{ ok: true } | ActionFailure<{ message: string }>>;             // поле id
  ```
  Недопустимі значення → `fail(400, { message })` з текстами «Вкажіть дату й час прогулянки.», «Час прогулянки не може бути в майбутньому.», «Кількість має бути від 0 до 9.»; неіснуючий `id` → `fail(404, { message: 'Цієї прогулянки вже немає.' })`.
- Produces (`+page.server.ts`):
  ```ts
  type WalkView = { id: number; time: string; userName: string; peeCount: number; pooCount: number; localInput: string };
  load → { last: (WalkView & { walkedAt: string }) | null;      // ISO
           today: WalkView[]; lastPeeAt: string | null; nextAt: string; maxLocalInput: string }
  actions: { walk, edit, delete }
  ```
  `walk`: `validateCounts(form.pee, form.poo)` → `createWalk`; якщо `created`, `void sendSlack(slackWalkText(...))` без очікування; повертає `{ ok: true, time: 'HH:MM', created }`. Невірні лічильники → `fail(400, …)` без запису й без Slack.
- Produces (компоненти): `Stepper` — props `name: string`, `emoji: string`, `label: string`, `value: number` (bindable), сам рендерить `<input type="hidden" name value>`; `WalkRow` — props `walk: WalkView`, `onedit: (w: WalkView) => void`; `EditSheet` — props `walk: WalkView | null`, `maxLocalInput: string`, `onclose`; містить форми `?/edit` і `?/delete` з підтвердженням видалення; `ProfileMenu` — props `user: SessionUser`.

- [ ] **Step 1: Тести дій, що падають** (`resetDb()`, користувач, `sendSlack` замінено через `vi.mock('$lib/server/slack')`; `event(form)` збирає мінімальний `RequestEvent` з `locals.user` і `request.formData()`):
  ```ts
  test('walk action records now with given counts and notifies Slack once', async () => {
    const r = await actions.walk(event({ pee: '3', poo: '0' })); expect(r).toMatchObject({ ok: true, created: true });
    const rows = await db.select().from(walks); expect(rows).toHaveLength(1); expect(rows[0]).toMatchObject({ peeCount: 3, pooCount: 0 });
    expect(sendSlack).toHaveBeenCalledTimes(1); expect(vi.mocked(sendSlack).mock.calls[0][0]).toContain('💦💦💦, без 💩'); });
  test('walk action does not wait for Slack and survives its failure', async () => {
    vi.mocked(sendSlack).mockReturnValue(new Promise(() => {}));               // ніколи не завершується
    expect(await actions.walk(event({ pee: '2', poo: '1' }))).toMatchObject({ ok: true }); expect(await db.select().from(walks)).toHaveLength(1); });
  test('double tap creates one walk and one Slack message', async () => {
    await actions.walk(event({ pee: '2', poo: '1' })); const r = await actions.walk(event({ pee: '2', poo: '1' }));
    expect(r).toMatchObject({ ok: true, created: false }); expect(await db.select().from(walks)).toHaveLength(1); expect(sendSlack).toHaveBeenCalledTimes(1); });
  test.each([{ pee: '99', poo: '1' }, { pee: '-1', poo: '1' }, { pee: 'abc', poo: '1' }, { poo: '1' }])('tampered counts %j → 400, nothing stored', async (f) => {
    const r = await actions.walk(event(f)); expect(r).toMatchObject({ status: 400 }); expect(await db.select().from(walks)).toHaveLength(0); expect(sendSlack).not.toHaveBeenCalled(); });
  test('edit: bad time 400, future 400, missing id 404, valid ok and no Slack', async () => {
    await actions.walk(event({ pee: '2', poo: '1' })); const id = String((await db.select().from(walks))[0].id); vi.mocked(sendSlack).mockClear();
    const now = new Date();
    expect(await editWalkAction(fd({ id, walkedAt: '', pee: '1', poo: '1' }), now)).toMatchObject({ status: 400 });
    expect(await editWalkAction(fd({ id, walkedAt: '2999-01-01T10:00', pee: '1', poo: '1' }), now)).toMatchObject({ status: 400 });
    expect(await editWalkAction(fd({ id: '99999', walkedAt: '2026-01-01T10:00', pee: '1', poo: '1' }), now)).toMatchObject({ status: 404 });
    expect(await editWalkAction(fd({ id: 'x', walkedAt: '2026-01-01T10:00', pee: '1', poo: '1' }), now)).toMatchObject({ status: 404 });
    expect(await editWalkAction(fd({ id, walkedAt: '2026-01-01T10:00', pee: '4', poo: '0' }), now)).toEqual({ ok: true });
    expect((await db.select().from(walks))[0]).toMatchObject({ peeCount: 4, pooCount: 0, walkedAt: new Date('2026-01-01T08:00:00Z') });
    expect(sendSlack).not.toHaveBeenCalled(); });
  test('delete: ok, then 404 for the already deleted walk', async () => {
    await actions.walk(event({ pee: '2', poo: '1' })); const id = String((await db.select().from(walks))[0].id);
    expect(await deleteWalkAction(fd({ id }))).toEqual({ ok: true }); expect(await deleteWalkAction(fd({ id }))).toMatchObject({ status: 404 }); });
  test('load on empty database', async () => {
    const d = await load(event({})); expect(d).toMatchObject({ last: null, today: [], lastPeeAt: null }); expect(typeof d.nextAt).toBe('string'); });
  test('load: today list is the current dog day, ascending, with Kyiv times', async () => {
    // дві прогулянки сьогодні та одна вчора через createWalk + updateWalk
    const d = await load(event({})); expect(d.today).toHaveLength(2); expect(d.today[0].time < d.today[1].time).toBe(true); expect(d.last?.id).toBe(d.today[1].id); });
  ```
- [ ] **Step 2:** `npm run test:db` → FAIL.
- [ ] **Step 3: Реалізувати `actions.ts` і `+page.server.ts`.**
- [ ] **Step 4:** `npm run test:db` → PASS.
- [ ] **Step 5: Компоненти й сторінка.** Розмітка, класи й CSS — з `docs/prototype/index.html` (екран `viewHome`, шторки `account`, `edit`, `confirm`), правила — з `docs/design-system/README.md`. Вимоги, яких прототип не фіксує:
  - Верхній рядок: круглий кадр 72px з `static/rutik.gif` (CSS кадрування з прототипу, клас `logo-round`), назва «Рутік» стилем `title`, праворуч аватар 48px: `<img>` з `user.pictureUrl` (`referrerpolicy="no-referrer"`), а якщо його немає або він не завантажився, перша літера імені.
  - Панель `cone`: «Остання прогулянка», час стилем `time`, під ним `ago(...)`, ім'я, `marksText`; без прогулянок «Ще не гуляли».
  - Рядок стилем `title`: «Малявка не пісяна» + перенос + `sinceText(now − lastPeeAt)`; без `lastPeeAt` «Малявка ще не пісяла». Клас `late`, коли `now > nextAt`. `now` на клієнті оновлюється кожні 30 секунд (`$state` + `setInterval`), а при поверненні на вкладку (`visibilitychange`) викликається `invalidateAll()`.
  - Форма `?/walk` з `use:enhance`: два `Stepper` (💦 `pee` = 2, 💩 `poo` = 1) і кнопка «Рутік вигуляна»; після успіху лічильники повертаються до 2 і 1, з'являється повідомлення `role="status"` «Записано о HH:MM» на 3,5 секунди; `created: false` показує «Прогулянку вже записано хвилину тому.»; помилка показує `message` кольором `danger`.
  - «Сьогодні N з 3» і список `WalkRow`; без прогулянок «Сьогодні ще не гуляли.». Новий рядок з'являється з анімацією 150 мс, вимкненою за `prefers-reduced-motion`.
  - `EditSheet`: поле `datetime-local` (`max = maxLocalInput`), два `Stepper`, «Зберегти зміни», «Видалити прогулянку» → підтвердження «Видалити прогулянку о HH:MM?» з кнопками «Видалити прогулянку» і «Залишити». Помилку дії показувати в шторці.
  - `ProfileMenu`: ім'я, посилання-кнопка «Історія» на `/history`, форма `POST /logout` з кнопкою «Вийти», «Скасувати».
  - Шторки закриваються клавішею Escape і натиском на затемнення; фокус переходить у шторку при відкритті й повертається на кнопку, що її відкрила.
  - Без JavaScript форма `?/walk` усе одно записує прогулянку (приховані поля мають значення за замовчуванням).
- [ ] **Step 6:** `npm run check` → без помилок. Вручну в `npm run dev` на ширині 390px порівняти з прототипом: записати прогулянку, змінити лічильники, відредагувати час, видалити, відкрити меню профілю.
- [ ] **Step 7: Коміт** `feat: home screen with walk recording, editing and deletion`.

---

### Task 8: Історія

**Files:**
- Create: `src/routes/history/+page.server.ts`, `src/routes/history/+page.svelte`
- Test: `src/routes/history/page.server.db.test.ts`

**Interfaces:**
- Consumes: `historyPage` (задача 5), `editWalkAction`, `deleteWalkAction`, `WalkRow`, `EditSheet` (задача 7), `dayTitle` (задача 3).
- Produces: `load` читає `?p=` (сторінки з нуля; не число → 0) → `{ days: { title: string; count: number; walks: WalkView[] }[]; page: number; pages: number; maxLocalInput: string }`; `actions: { edit, delete }` викликають спільні дії.

- [ ] **Step 1: Тести, що падають:**
  ```ts
  test('load returns 7 days with titles and clamps the page', async () => {
    // 9 «собачих днів» по дві прогулянки
    const d = await load(event({}, '?p=0')); expect(d.days).toHaveLength(7); expect(d.pages).toBe(2); expect(d.days[0].count).toBe(2);
    expect((await load(event({}, '?p=1'))).days).toHaveLength(2); expect((await load(event({}, '?p=50'))).page).toBe(1);
    expect((await load(event({}, '?p=abc'))).page).toBe(0); });
  test('load on empty database', async () => { expect(await load(event({}, ''))).toMatchObject({ days: [], page: 0, pages: 1 }); });
  ```
- [ ] **Step 2:** `npm run test:db` → FAIL.
- [ ] **Step 3: Реалізувати `+page.server.ts` і сторінку** за екраном `viewHistory` прототипу: заголовок «Історія» і кнопка «Назад» на `/`; для кожного дня підпис «{title}, {count} з 3» і список `WalkRow`; унизу навігація `aria-label="Сторінки історії"` з посиланнями-кнопками «Новіші» (`?p=page−1`) і «Давніші» (`?p=page+1`) та текстом «{page+1} з {pages}», крайня кнопка неактивна; за однієї сторінки навігації немає; порожня історія: «Прогулянок ще немає.». Якщо після видалення сторінка спорожніла, `load` уже повертає притиснуту сторінку.
- [ ] **Step 4:** `npm run test:db` → PASS; `npm run check` → без помилок. Вручну: гортання, редагування й видалення з історії.
- [ ] **Step 5: Коміт** `feat: paginated walk history`.

---

### Task 9: Нагадування за розкладом

**Files:**
- Create: `src/lib/server/scheduler.ts`
- Modify: `src/hooks.server.ts` (додати `init`)
- Test: `src/lib/server/scheduler.db.test.ts`

**Interfaces:**
- Consumes: `decideReminder`, `slackReminderText` (задача 3), `recentWalks`, `sentReminderKeys`, `markReminderSent` (задача 5), `sendSlack` (задача 6), `migrate` (задача 4).
- Produces:
  ```ts
  export async function reminderTick(now: Date): Promise<'none' | 'sent' | 'silenced'>;
  export function startScheduler(): void;      // node-cron '* * * * *'; повторний виклик нічого не робить
  ```
  `reminderTick`: `recentWalks` → `sentReminderKeys([сьогодні, завтра])` → `decideReminder`; якщо `null` → `'none'`; `markReminderSent` → якщо `false` → `'none'`; якщо `send` → `await sendSlack(slackReminderText(...))` → `'sent'`, інакше `'silenced'`. Виняток усередині тика логується і не зупиняє розклад.

- [ ] **Step 1: Тести, що падають** (`sendSlack` замінено; `S` за замовчуванням; час через `k(...)`):
  ```ts
  test('sends once when the walk is 30 minutes late', async () => {
    // сьогодні прогулянки о 07:45 і 14:10 Києва
    expect(await reminderTick(k('2026-12-11T20:29'))).toBe('none'); expect(await reminderTick(k('2026-12-11T20:30'))).toBe('sent');
    expect(await reminderTick(k('2026-12-11T20:31'))).toBe('none'); expect(sendSlack).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendSlack).mock.calls[0][0]).toBe('⏰ Час вигуляти Рутіка. Остання прогулянка була о 14:10 (6 год тому).'); });
  test('a recorded walk cancels the reminder for its slot', async () => {
    // ще й прогулянка о 20:05
    expect(await reminderTick(k('2026-12-11T20:45'))).toBe('none'); expect(sendSlack).not.toHaveBeenCalled(); });
  test('empty database: morning reminder at 08:30', async () => { expect(await reminderTick(k('2026-12-11T08:30'))).toBe('sent'); });
  test('Slack failure does not throw and is not retried on the next tick', async () => {
    vi.mocked(sendSlack).mockResolvedValue(false);
    expect(await reminderTick(k('2026-12-11T08:30'))).toBe('sent'); expect(await reminderTick(k('2026-12-11T08:31'))).toBe('none'); });
  ```
- [ ] **Step 2:** `npm run test:db` → FAIL.
- [ ] **Step 3: Реалізувати `scheduler.ts`**; встановити `node-cron`. У `hooks.server.ts` додати `export const init = async () => { await migrate(); startScheduler(); }`; захист від подвійного запуску в режимі розробки через прапорець на `globalThis`; під час `vitest` і `vite build` планувальник не стартує.
- [ ] **Step 4:** `npm run test:db` → PASS.
- [ ] **Step 5: Коміт** `feat: scheduled walk reminders`.

---

### Task 10: Розгортання та README

**Files:**
- Create: `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `Caddyfile`, `static/manifest.webmanifest`, `static/icon-192.png`, `static/icon-512.png`, `README.md`
- Modify: `src/app.html` (manifest, `theme-color` `#f8f1e4`, `apple-touch-icon`), `.env.example` (додати `DOMAIN`, `POSTGRES_PASSWORD`)

**Interfaces:**
- Consumes: зібраний застосунок (`npm run build` → `build/`), `migrate()` в `init`.

- [ ] **Step 1: `Dockerfile`** у два етапи на `node:22-alpine`: збірка (`npm ci`, `npm run build`, `npm prune --omit=dev`) і запуск від користувача `node` з `build/`, `node_modules/`, `package.json`, `drizzle/`; `CMD ["node", "build"]`; `ENV NODE_ENV=production PORT=3000`. `.dockerignore`: `node_modules`, `.svelte-kit`, `build`, `.env`, `.git`, `.idea`.
- [ ] **Step 2: `docker-compose.yml`**: `db` (postgres:16, том `pgdata`, healthcheck `pg_isready`, пароль із `POSTGRES_PASSWORD`, без опублікованого порту); `app` (build `.`, `env_file: .env`, `DATABASE_URL` на `db`, `depends_on` зі `service_healthy`, `restart: unless-stopped`); `caddy` (caddy:2, порти 80 і 443, томи для сертифікатів, `Caddyfile`: `{$DOMAIN} { reverse_proxy app:3000 }`); `backup` (postgres:16, том `backups`, цикл: раз на добу `pg_dump` у файл із датою в назві, після чого лишити 14 найновіших файлів).
- [ ] **Step 3: Іконки й manifest.** Вирізати з першого кадру `static/rutik.gif` квадрат 300×300 від точки (172, 10) і зберегти як PNG 192 і 512 (`ffmpeg -i static/rutik.gif -vf "select=eq(n\,0),crop=300:300:172:10,scale=512:512" -frames:v 1 static/icon-512.png`, так само 192). `manifest.webmanifest`: `name` «Рутік», `lang` `uk`, `display` `standalone`, `start_url` `/`, `background_color` і `theme_color` `#f8f1e4`, обидві іконки.
- [ ] **Step 4: Перевірка збірки.** `docker compose build` → успіх. З тестовим `.env` (заглушки для Google і Slack, `ORIGIN=http://localhost:3000`): `docker compose up -d db app`; `curl -sI http://localhost:3000/` (порт тимчасово опублікувати через override) → `303` або `302` на `/login`; `curl -s http://localhost:3000/login` містить «Увійти через Google»; у журналі `app` немає помилок міграцій. Потім `docker compose down`.
- [ ] **Step 5: `README.md`** українською: що це; локальний запуск (`docker compose -f docker-compose.dev.yml up -d`, `.env` з `.env.example`, `npm run dev`); тести (`npm run test:unit`, `npm run test:db`); таблиця всіх змінних середовища зі значеннями за замовчуванням і поясненням; три ручні кроки власника: OAuth-клієнт у Google Cloud Console (тип «Web application», redirect URI `https://<домен>/login/google/callback`, екран згоди в режимі тестування з двома тестовими користувачами), Slack-канал з Incoming Webhook, VPS із Docker і A-запис домену; розгортання (`git clone`, заповнити `.env`, `docker compose up -d --build`); відновлення з резервної копії однією командою `psql`; оновлення (`git pull`, `docker compose up -d --build`). Жодних справжніх ключів, адрес webhook чи паролів: лише заглушки.
- [ ] **Step 6:** `npm run test:unit && npm run test:db && npm run check` → усе зелене.
- [ ] **Step 7: Коміт** `chore: Docker deployment, PWA manifest and README`.

---

## Після всіх задач

Пройти вручну на телефоні (або в емуляції 390px) сценарії з прототипу: вхід дозволеним і недозволеним акаунтом, запис одним дотиком, запис без «как», подвійний натиск, редагування часу забутої прогулянки, видалення, гортання історії, вихід. Справжній вхід через Google і справжній Slack перевіряються лише після того, як власник створить OAuth-клієнт і webhook та заповнить `.env`.
