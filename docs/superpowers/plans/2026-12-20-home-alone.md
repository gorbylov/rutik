# Сам удома: план реалізації

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** У застосунку є розділ «Сам удома»: він веде тренування Рутіка від тривоги розлуки за етапами плану, підказує тривалість кожного виходу, міряє час, записує сесії, шле сповіщення в Slack і показує динаміку.

**Architecture:** Усі правила (тривалості, стан сесії, залік, підказки, тексти) — чисті функції в `src/lib/training/`, спільні для сервера й браузера, тестуються без бази. Чотири нові таблиці з репозиторієм у `src/lib/server/training/`. Розділ — п'ять сторінок під `/alone`. Жива сесія живе в `localStorage` телефона (чистий редуктор `live.ts`) і йде на сервер одним запитом у кінці.

**Tech Stack:** SvelteKit 3 (Svelte 5 runes), TypeScript, PostgreSQL 16 + Drizzle, Vitest. Нових залежностей немає.

**Spec:** `docs/superpowers/specs/2026-12-20-home-alone-design.md`. Прототип, який правив власник: `docs/prototype/home-alone.html` (відкривається файлом у браузері) — взірець розмітки, стилів і всіх текстів; там же масив `STAGES` і списки фраз.

## Global Constraints

- Тест спершу: кожен тест має впасти до реалізації. Команди: `npm run test:unit`, `npm run test:db` (потрібна база: `docker start rutik-db-1`), `npm run check` (0 помилок, 0 попереджень).
- Нових npm-залежностей не додавати. Середовища для тестів розмітки немає: `.svelte`-файли перевіряє лише `npm run check`; екрани в браузері перевіряє ведучий після всіх завдань.
- Тексти українською, дослівно з прототипу й специфікації. Рутік у текстах жіночого роду. Імена людей — `users.display_name` як є.
- Тривалості всюди в цілих секундах. Результат виходу: `'calm' | 'tense' | 'fail'`. Стан сесії: `'С' | 'Н' | 'З'` (кирилиця).
- Дата сесії й дата сигналів — «собачий день»: `dogDate(ts, config.settings)` з `src/lib/walks/time.ts`.
- Екрани `/alone`, `/alone/session` (усі фази) і підсумок сесії вміщаються без вертикальної прокрутки при 360×660 і 390×660. `/alone/sessions`, `/alone/stages`, `/alone/rules` прокручуються.
- У компонентах лише токени з `docs/design-system/tokens.css` і класи з `src/app.css`; hex-кольорів немає. Жовта кнопка `.btn-primary` на екрані щонайбільше одна.
- Наявні сторінки (`/`, `/history`, `/schedule`), прогноз і нагадування не міняються, окрім `ProfileMenu.svelte`.
- У файлах `src/routes` імпорти через `#lib/...` з розширенням `.ts`; усередині `src/lib` — відносні без розширення. Коментарі в коді українською, короткі.
- Фрагменти тестів показують назви й перевірки; імпорти, `beforeEach` і допоміжні функції бери з сусідніх тестів (`test/db.ts`: `resetDb`, `addUser`; `test/event.ts`: `event`; зразок тесту сторінки: `src/routes/schedule/page.server.db.test.ts`).
- Коміти закінчуються рядком `Co-Authored-By:` з назвою моделі, яка писала код. Не пушити.

## Review Focus

- **Сміття на `/alone/session?/save`** (не uuid, етап 8, порожній список, 41 вихід, тривалість 0 або 43201, невідомий результат, зіпсований JSON, етап 0 з двома виходами): 400 «Невірні дані сесії.», у базі нічого. Тести в Task 1 (`parseExits`) і Task 4.
- **Та сама сесія надіслана двічі** (людина натиснула «Завершити» ще раз після збою мережі): один рядок, одне сповіщення в Slack, підсумок повертається обидва рази. Тести в Task 3 і Task 4.
- **Етап назад і знову вперед:** старі сесії й галочки не дають ні «3 поспіль», ні попередження про два зриви; стовпчики показують усю історію. Тести в Task 2 і Task 4.
- **Після зриву підказка не повертається до рівня зриву**, зокрема коли зрив стався на другому виході. Тест у Task 1.
- **Порожній початок:** немає сесій, вимірів, сигналів, у системі одна людина — усі екрани відкриваються, `base` 10 с, рядка про другу людину немає. Тести в Task 2 і Task 4.
- **Зіпсований або чужий запис у `localStorage`:** `parseLive` повертає `null`, сторінка починає чисту сесію. Тест у Task 6.

---

### Task 1: Етапи, формат тривалості, правила однієї сесії

**Files:**
- Create: `src/lib/training/types.ts`, `src/lib/training/stages.ts`, `src/lib/training/format.ts`, `src/lib/training/session.ts`
- Test: `src/lib/training/format.test.ts`, `src/lib/training/session.test.ts`, `src/lib/training/stages.test.ts`

**Interfaces:**
- Consumes: нічого.
- Produces:

```ts
// types.ts
export type ExitResult = 'calm' | 'tense' | 'fail';
export type Exit = { s: number; r: ExitResult };
export type SessionState = 'С' | 'Н' | 'З';

// stages.ts
export type StageKind = 'probe' | 'cues' | 'exits';
export type Stage = {
	n: number; short: string; name: string; span: string; kind: StageKind;
	/** Ціль у секундах; null для етапів 0 і 1; для 6 і 7 береться goalSec. */
	target: number | null; range: string | null; per: string | null;
	goal: string; todo: string[];
	/** Умови переходу, які відмічає людина (галочки). Авто-умови сюди не входять. */
	manual: string[];
};
export const STAGES: readonly Stage[]; // 8 штук, тексти дослівно з STAGES прототипу
/** Ціль етапу: 2 → 300, 3 → 120, 4 → 600, 5 → 1800, 6 і 7 → goalSec, 0 і 1 → null. */
export function targetOf(stage: number, goalSec: number): number | null;
/** Підпис діапазону; для етапу 6 — `30 хв → ${fmtDuration(goalSec)}`. */
export function rangeOf(stage: number, goalSec: number): string | null;

// format.ts
export function fmtDuration(sec: number): string; // '45 с', '1 хв 5 с', '10 хв', '1 год 30 хв'
export function fmtClock(sec: number): string;    // '0:07', '12:40', '61:05'
/** Округлення за специфікацією: <60 → до 5 с (мінімум 5); <600 → до 10 с; далі до хвилини. */
export function snapDuration(sec: number): number;

// session.ts
export const MAX_EXITS = 40;
export const MAX_EXIT_SEC = 43_200;
export function longestOk(exits: Exit[]): number; // 0, якщо вдалих немає
export function failCount(exits: Exit[]): number;
export function stateOf(exits: Exit[]): SessionState;
/** Наступний вихід за таблицею з восьми правил специфікації. target === null (пробний) → { s: 0, why: '' }. */
export function nextExit(base: number, target: number | null, exits: Exit[]): { s: number; why: string };
/** Рядок JSON → виходи; null, якщо це не масив із 1–40 об'єктів { s: ціле 1–43200, r: один із трьох }. */
export function parseExits(raw: unknown): Exit[] | null;
```

`manual` за етапами (авто-умови прототипу прибрано): 0 → три останні тексти чек-листа прототипу; 1 → два останні; 3, 4, 5 → по одному; 2, 6, 7 → порожньо.

- [ ] **Step 1: Написати тести, що падають**

```ts
// format.test.ts
test('fmtDuration', () => {
	expect([45, 60, 65, 600, 3600, 5400, 14400].map(fmtDuration)).toEqual(['45 с', '1 хв', '1 хв 5 с', '10 хв', '1 год', '1 год 30 хв', '4 год']);
});
test('fmtClock', () => { expect([7, 760, 3665].map(fmtClock)).toEqual(['0:07', '12:40', '61:05']); });
test('snapDuration', () => { expect([3, 32, 33, 65, 74, 610, 1000].map(snapDuration)).toEqual([5, 30, 35, 70, 70, 600, 1020]); });

// session.test.ts
const c = (s: number): Exit => ({ s, r: 'calm' }), t = (s: number): Exit => ({ s, r: 'tense' }), f = (s: number): Exit => ({ s, r: 'fail' });
/** Програє сесію: кожен вихід триває рівно за підказкою, результати з рядка 'ccfct'. */
function play(base: number, target: number, results: string): number[] {
	const exits: Exit[] = [], out: number[] = [];
	for (const ch of results) { const p = nextExit(base, target, exits); out.push(p.s); exits.push({ s: p.s, r: ch === 'c' ? 'calm' : ch === 't' ? 'tense' : 'fail' }); }
	return out;
}
test('all calm: warm-up, record level, then long and short alternate', () => {
	expect(play(65, 120, 'ccccccc')).toEqual([35, 70, 35, 80, 40, 90, 45]);
});
test('a fail on the fourth exit', () => { expect(play(65, 120, 'cccfcccc')).toEqual([35, 70, 35, 80, 35, 20, 70, 35]); });
test('a fail on the second exit never returns to the failed level', () => { expect(play(65, 120, 'cfcccc')).toEqual([35, 70, 35, 20, 35, 35]); });
test('a fail with no successful exit before it', () => { expect(nextExit(65, 120, [f(30)]).s).toBe(15); });
test('tense repeats without growth', () => { expect(nextExit(65, 120, [c(35), t(70)])).toEqual({ s: 70, why: 'було напружено: повторюємо без подовження' }); });
test('growth stops at the stage target and is capped at +15 min', () => {
	expect(nextExit(110, 120, [c(55), c(110), c(55)])).toEqual({ s: 120, why: 'ціль етапу' });
	expect(nextExit(7200, 14400, [c(3600), c(7200), c(3600)]).s).toBe(8100);
});
test('explanations', () => {
	expect(nextExit(65, 120, []).why).toBe('розминка: половина минулого рекорду');
	expect(nextExit(65, 120, [c(35)]).why).toBe('рівень минулого рекорду');
	expect(nextExit(65, 120, [c(35), c(70)]).why).toBe('після довгого короткий');
	expect(nextExit(65, 120, [c(35), c(70), c(35)]).why).toBe('спокійно, тож на 10–20% довше');
	expect(nextExit(65, 120, [c(35), f(70)]).why).toBe('після зриву: рівень останнього вдалого');
	expect(nextExit(65, 120, [c(35), f(70), c(35)]).why).toBe('ще один легший після зриву');
	expect(nextExit(65, 120, [c(35), f(70), c(35), c(20)]).why).toBe('після зриву сьогодні без подовження');
});
test('probe has no plan', () => { expect(nextExit(10, null, [])).toEqual({ s: 0, why: '' }); });
test('longestOk, failCount, stateOf', () => {
	expect([longestOk([c(20), f(50), t(30)]), longestOk([f(9)]), failCount([c(20), f(50), f(5)])]).toEqual([30, 0, 2]);
	expect([stateOf([c(1)]), stateOf([c(1), t(2)]), stateOf([t(2), f(3)])]).toEqual(['С', 'Н', 'З']);
});
test('parseExits accepts a valid list', () => { expect(parseExits('[{"s":35,"r":"calm"},{"s":70,"r":"fail"}]')).toEqual([c(35), f(70)]); });
test.each(['', 'x', '{}', '[]', '[{"s":0,"r":"calm"}]', '[{"s":43201,"r":"calm"}]', '[{"s":1.5,"r":"calm"}]', '[{"s":5,"r":"ok"}]', '[{"s":5}]', '[5]', JSON.stringify(Array(41).fill({ s: 5, r: 'calm' })), null, 7])('parseExits rejects %s', (raw) => {
	expect(parseExits(raw)).toBeNull();
});

// stages.test.ts
test('stage table', () => {
	expect(STAGES.map((x) => x.kind)).toEqual(['probe', 'cues', 'exits', 'exits', 'exits', 'exits', 'exits', 'exits']);
	expect(STAGES.map((x) => x.manual.length)).toEqual([3, 2, 0, 1, 1, 1, 0, 0]);
	expect([0, 1, 2, 3, 4, 5, 6, 7].map((n) => targetOf(n, 7200))).toEqual([null, null, 300, 120, 600, 1800, 7200, 7200]);
	expect(rangeOf(6, 7200)).toBe('30 хв → 2 год');
});
```

- [ ] **Step 2: Запустити `npm run test:unit` — нові тести падають (модулів немає).**
- [ ] **Step 3: Реалізувати чотири файли.** Правила `nextExit` — таблиця «Наступний вихід» специфікації, у тому самому порядку; кожна тривалість проходить через `snapDuration`, крім «як останній» і «останній вдалий», які повертаються як є.
- [ ] **Step 4: `npm run test:unit` і `npm run check` — зелені.**
- [ ] **Step 5: Коміт** `feat: home-alone stages and exit rules`.

---

### Task 2: Прогрес етапу й тексти

**Files:**
- Create: `src/lib/training/progress.ts`, `src/lib/training/texts.ts`
- Test: `src/lib/training/progress.test.ts`, `src/lib/training/texts.test.ts`

**Interfaces:**
- Consumes: Task 1 (`Exit`, `SessionState`, `longestOk`, `failCount`, `stateOf`, `fmtDuration`, `snapDuration`).
- Produces:

```ts
// progress.ts
/** Сесія, як її бачать правила: date — «собачий день» початку. Списки завжди від старих до нових. */
export type Past = { stage: number; startedAt: Date; date: string; exits: Exit[] };
export type Cue = { date: string; ok: number; total: number };
export const DAY_MS = 86_400_000;

/** Менший із двох останніх вимірів; null без вимірів. probes — секунди, від старих до нових. */
export function threshold(probes: number[]): number | null;
/** Останні два виміри близькі: більший ≤ 1,5 × менший. */
export function probesAgree(probes: number[]): boolean;
/** Робочий рівень: найдовший вдалий останньої сесії етапів 2–7; інакше 0,8 × поріг; інакше 10. З cut — ще × 0,6. Не округлюється. */
export function baseLevel(sessions: Past[], probes: number[], cut: boolean): number;
/** Залікові сесії: stage збігається і startedAt ≥ since. */
export function counted(sessions: Past[], stage: number, since: Date): Past[];
/** Скільки останніх залікових сесій поспіль мають стан С і найдовший вдалий ≥ target; не більше 3. */
export function streak(list: Past[], target: number): number;
/** Дві останні залікові сесії зі зривами. */
export function twoFails(list: Past[]): boolean;
/** Три тижні без прогресу (правило 4 «одного рядка» специфікації). */
export function plateau(list: Past[], since: Date, now: Date): boolean;
/** Етап 6: в етап увійшли ≥ 14 днів тому, залікові сесії є, за останні 14 днів серед них немає зривів. */
export function twoCleanWeeks(list: Past[], since: Date, now: Date): boolean;
/** Етап 1: три останні зараховані дні йдуть поспіль, у кожному total ≥ 10 і ok/total ≥ 0,9; сьогоднішній день зараховується лише з total ≥ 10. */
export function cuesPass(cues: Cue[], today: string): boolean;
/** Один день: total ≥ 10 і ok/total ≥ 0,9. */
export function cueDayGood(c: Cue): boolean;

export type Hint =
	| { kind: 'rollback' } | { kind: 'advance' } | { kind: 'checks' } | { kind: 'plateau' } | { kind: 'cut' }
	| { kind: 'quip'; text: string };
/** Рядок під карткою. Для етапів 0 і 1 завжди quip із текстом етапу з прототипу. */
export function hintOf(a: {
	stage: number; kind: 'probe' | 'cues' | 'exits'; target: number | null; cut: boolean;
	list: Past[]; lastOk: number; allChecks: boolean; since: Date; now: Date;
}): Hint;

// texts.ts
export const QUIP_OUT: readonly string[]; // 5 фраз із прототипу
export function quipSafe(sec: number): string;          // пороги 30, 120, 600, 1800 с
export function quipOut(n: number): string;             // QUIP_OUT[n % 5]
export function quipResult(state: SessionState, exits: number): string; // QUIP_RES[state][exits % 2]
export const STAGE_QUIP: Record<0 | 1, string>;         // фрази етапів 0 і 1 з прототипу
/** Рядок про наслідок на підсумку (таблиця специфікації). */
export function effectText(a: { state: SessionState; longest: number; target: number; streak: number; twoFails: boolean }): string;
export function slackSessionText(a: { by: string; stage: number; exits: Exit[]; target: number; streak: number }): string;
export function slackProbeText(by: string, sec: number): string;
```

Порядок у `hintOf` для `kind === 'exits'`: `twoFails && !cut` → rollback; етапи 2–6 і `streak ≥ 3 && allChecks` (для етапу 6 викликач уже врахував у `allChecks` «2 тижні без зривів») → advance; етапи 2–6 і `streak ≥ 3` → checks; `plateau` → plateau; `cut` → cut; інакше `quip` з `quipSafe(lastOk)`.

- [ ] **Step 1: Написати тести, що падають**

```ts
// progress.test.ts
const NOW = new Date('2026-12-20T12:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * DAY_MS); // n днів тому
/** Сесія n днів тому: 'c120 f70 t30' → виходи. */
function ses(daysAgo: number, stage: number, spec: string): Past {
	const exits = spec.split(' ').map((x) => ({ s: +x.slice(1), r: ({ c: 'calm', t: 'tense', f: 'fail' } as const)[x[0] as 'c' | 't' | 'f'] }));
	const at = day(daysAgo);
	return { stage, startedAt: at, date: at.toISOString().slice(0, 10), exits };
}
test('threshold and agreement use the last two probes', () => {
	expect([threshold([]), threshold([28]), threshold([5, 33, 28])]).toEqual([null, 28, 28]);
	expect([probesAgree([28]), probesAgree([5, 33, 28]), probesAgree([20, 31])]).toEqual([false, true, false]);
});
test('baseLevel', () => {
	expect(baseLevel([], [], false)).toBe(10);
	expect(baseLevel([], [30], false)).toBe(24);
	expect(baseLevel([ses(2, 3, 'c40 c65'), ses(1, 0, 'f20')], [30], false)).toBe(65);
	expect(baseLevel([ses(2, 3, 'c40 c65')], [30], true)).toBeCloseTo(39);
});
test('streak counts only calm sessions at target since stage entry', () => {
	const all = [ses(9, 3, 'c120'), ses(3, 3, 'c120'), ses(2, 3, 'c125'), ses(1, 3, 'c130')];
	expect(streak(counted(all, 3, day(10)), 120)).toBe(3);
	expect(streak(counted(all, 3, day(2.5)), 120)).toBe(2);          // увійшли в етап пізніше
	expect(streak([ses(3, 3, 'c120'), ses(2, 3, 'c120 t60'), ses(1, 3, 'c120')], 120)).toBe(1);
	expect(streak([ses(2, 3, 'c120'), ses(1, 3, 'c110')], 120)).toBe(0);
	expect(counted([ses(1, 4, 'c120')], 3, day(10))).toEqual([]);
});
test('twoFails', () => {
	expect(twoFails([ses(2, 3, 'c30 f60'), ses(1, 3, 'f65 c30')])).toBe(true);
	expect(twoFails([ses(2, 3, 'c30 f60'), ses(1, 3, 'c30')])).toBe(false);
	expect(twoFails([ses(1, 3, 'f60')])).toBe(false);
});
test('plateau', () => {
	const flat = [ses(30, 3, 'c60'), ses(10, 3, 'c55'), ses(2, 3, 'c60')];
	expect(plateau(flat, day(40), NOW)).toBe(true);
	expect(plateau([...flat, ses(1, 3, 'c70')], day(40), NOW)).toBe(false); // є прогрес
	expect(plateau(flat, day(15), NOW)).toBe(false);                        // в етапі менше 21 дня
	expect(plateau([ses(30, 3, 'c60')], day(40), NOW)).toBe(false);         // за останні 21 день сесій не було
	expect(plateau([ses(10, 3, 'c55')], day(40), NOW)).toBe(false);         // нема з чим порівняти
});
test('twoCleanWeeks', () => {
	expect(twoCleanWeeks([ses(20, 6, 'c3600'), ses(3, 6, 'c5000')], day(21), NOW)).toBe(true);
	expect(twoCleanWeeks([ses(20, 6, 'c3600'), ses(3, 6, 'f5000')], day(21), NOW)).toBe(false);
	expect(twoCleanWeeks([ses(3, 6, 'c5000')], day(10), NOW)).toBe(false);
	expect(twoCleanWeeks([], day(21), NOW)).toBe(false);
});
test('cuesPass', () => {
	const good = [{ date: '2026-12-17', ok: 9, total: 10 }, { date: '2026-12-18', ok: 10, total: 10 }, { date: '2026-12-19', ok: 11, total: 12 }];
	expect(cuesPass(good, '2026-12-20')).toBe(true);
	expect(cuesPass([...good, { date: '2026-12-20', ok: 2, total: 4 }], '2026-12-20')).toBe(true);   // сьогодні ще не добрано
	expect(cuesPass([...good, { date: '2026-12-20', ok: 8, total: 10 }], '2026-12-20')).toBe(false); // сьогодні зараховано й провалено
	expect(cuesPass([good[0], good[2], { date: '2026-12-20', ok: 10, total: 10 }], '2026-12-20')).toBe(false); // пропущено день
	expect(cuesPass(good.slice(1), '2026-12-20')).toBe(false);
});
test('hintOf priority', () => {
	const base = { stage: 3, kind: 'exits' as const, target: 120, cut: false, lastOk: 65, allChecks: false, since: day(40), now: NOW };
	const fails = [ses(2, 3, 'f60'), ses(1, 3, 'f60')], three = [ses(3, 3, 'c120'), ses(2, 3, 'c120'), ses(1, 3, 'c120')];
	expect(hintOf({ ...base, list: fails }).kind).toBe('rollback');
	expect(hintOf({ ...base, list: fails, cut: true }).kind).toBe('cut');
	expect(hintOf({ ...base, list: three, allChecks: true }).kind).toBe('advance');
	expect(hintOf({ ...base, list: three }).kind).toBe('checks');
	expect(hintOf({ ...base, stage: 7, list: three, allChecks: true }).kind).toBe('quip');
	expect(hintOf({ ...base, list: [ses(30, 3, 'c60'), ses(2, 3, 'c60')] }).kind).toBe('plateau');
	expect(hintOf({ ...base, list: [] })).toEqual({ kind: 'quip', text: 'Сміття винести вже можна. Бігом і без розмов із сусідами.' });
	expect(hintOf({ ...base, stage: 0, kind: 'probe', target: null, list: [] })).toEqual({ kind: 'quip', text: STAGE_QUIP[0] });
});

// texts.test.ts
test('quipSafe thresholds', () => {
	expect([10, 30, 120, 600, 1800].map(quipSafe)).toEqual([
		'Цього вистачить, щоб зачинити двері. І одразу відчинити.', 'Сміття винести вже можна. Бігом і без розмов із сусідами.',
		'Кава з автомата внизу вже реальна. Латте ще ні.', 'Магазин біля дому, але лише якщо без черги.', 'Кіно без Рутіка. Короткометражне.']);
});
test('effectText', () => {
	const a = { longest: 120, target: 120, streak: 2, twoFails: false };
	expect(effectText({ ...a, state: 'С' })).toBe('Сесія в залік: 2 з 3 поспіль на цілі.');
	expect(effectText({ ...a, state: 'С', longest: 80 })).toBe('До цілі етапу ще 40 с.');
	expect(effectText({ ...a, state: 'Н' })).toBe('У залік «3 поспіль» не йде: була напруга.');
	expect(effectText({ ...a, state: 'З' })).toBe('Лічильник «3 поспіль» почнеться заново.');
	expect(effectText({ ...a, state: 'З', twoFails: true })).toBe('Друга сесія зі зривом поспіль: на головному екрані чекає порада.');
});
test('slack texts', () => {
	const exits = [{ s: 35, r: 'calm' }, { s: 70, r: 'fail' }, { s: 35, r: 'calm' }] as Exit[];
	expect(slackSessionText({ by: 'Юрчик', stage: 3, exits, target: 120, streak: 0 })).toBe(
		`🏠 Сам удома · Юрчик · етап 3 · найдовший вихід 35 с · виходів 3, зривів 1 · лічильник «3 поспіль» з нуля. ${quipResult('З', 3)}`);
	expect(slackSessionText({ by: 'Світланка', stage: 3, exits: [{ s: 120, r: 'calm' }], target: 120, streak: 1 })).toBe(
		`🏠 Сам удома · Світланка · етап 3 · найдовший вихід 2 хв · виходів 1, без зривів · 1 з 3 поспіль на цілі. ${quipResult('С', 1)}`);
	expect(slackProbeText('Юрчик', 28)).toBe('🏠 Сам удома · Юрчик · пробний вихід: 28 с до першого гавкоту.');
});
```

- [ ] **Step 2: `npm run test:unit` — нові тести падають.**
- [ ] **Step 3: Реалізувати обидва файли.** Хвости Slack: «{n} з 3 поспіль на цілі» (стан С, найдовший ≥ ціль), «до цілі ще {різниця}» (стан С), «була напруга, у залік не йде» (Н), «лічильник «3 поспіль» з нуля» (З).
- [ ] **Step 4: `npm run test:unit` і `npm run check` — зелені.**
- [ ] **Step 5: Коміт** `feat: home-alone progress rules and texts`.

---

### Task 3: Таблиці й репозиторій

**Files:**
- Modify: `src/lib/server/db/schema.ts`, `test/db.ts` (додати чотири таблиці в `TRUNCATE`)
- Create: `drizzle/0004_*.sql` і оновлені `drizzle/meta/*` (`npx drizzle-kit generate`, база не потрібна), `src/lib/server/training/repo.ts`
- Test: `src/lib/server/training/repo.db.test.ts`

**Interfaces:**
- Consumes: `Exit` з Task 1.
- Produces:

```ts
export type TrainingState = { stage: number; goalSec: number; cut: boolean; stageSince: Date };
export type SessionRow = { id: number; stage: number; userId: number; userName: string; startedAt: Date; exits: Exit[] };

/** Стан тренування; першого разу створює рядок (етап 0, ціль 14400, stage_since = now). */
export async function getState(now: Date): Promise<TrainingState>;
/** Новий етап: stage, stage_since = now, cut = false; галочки нового етапу видаляються. */
export async function setStage(stage: number, now: Date): Promise<void>;
export async function setGoal(goalSec: number, now: Date): Promise<void>;
export async function setCut(on: boolean, now: Date): Promise<void>;
/** Зберігає сесію. Якщо client_id уже є — нічого не міняє і повертає created: false з id наявної. Нова сесія знімає cut. */
export async function saveSession(a: { clientId: string; stage: number; userId: number; startedAt: Date; endedAt: Date; exits: Exit[] }): Promise<{ id: number; created: boolean }>;
/** Усі сесії від старих до нових (за started_at, потім id). */
export async function listSessions(): Promise<SessionRow[]>;
export async function deleteSession(id: number): Promise<boolean>;
/** Номери відмічених умов етапу, за зростанням. */
export async function checkedItems(stage: number): Promise<number[]>;
export async function setCheck(stage: number, item: number, on: boolean): Promise<void>;
/** +1 до total дня і +1 до ok, якщо calm. */
export async function addCue(date: string, calm: boolean): Promise<void>;
/** Останні limit днів із сигналами, від старих до нових. */
export async function recentCues(limit: number): Promise<{ date: string; ok: number; total: number }[]>;
```

Таблиці — дослівно розділ «Дані» специфікації: `training_state` (`id` smallint PK з перевіркою `id = 1`, `stage` 0–7, `goal_sec` 3600–28800, `cut`, `stage_since` timestamptz not null), `training_sessions` (`client_id` uuid unique, `stage` 0–7, `user_id` → `users.id` без каскаду, `started_at`, `ended_at`, `exits` jsonb not null, індекс за `started_at`), `training_checks` (PK `(stage, item)`), `training_cues` (PK `local_date`, `ok ≤ total`). Міграція лише створює таблиці й нічого не вставляє. Тому кожна функція, що читає чи пише стан (`setStage`, `setGoal`, `setCut`, `saveSession`), сама створює рядок `training_state`, якщо його ще немає.

- [ ] **Step 1: Написати тести, що падають**

```ts
const NOW = new Date('2026-12-20T10:00:00Z');
const UUID = '11111111-1111-4111-8111-111111111111', UUID2 = '22222222-2222-4222-8222-222222222222';
const exits = [{ s: 35, r: 'calm' }, { s: 70, r: 'fail' }] as Exit[];
const one = (over = {}) => ({ clientId: UUID, stage: 3, userId: yuriy, startedAt: NOW, endedAt: NOW, exits, ...over });

test('getState creates the row once', async () => {
	expect(await getState(NOW)).toEqual({ stage: 0, goalSec: 14400, cut: false, stageSince: NOW });
	expect((await getState(new Date(NOW.getTime() + 5000))).stageSince).toEqual(NOW);
});
test('setStage resets cut, entry time and the new stage checks only', async () => {
	await getState(NOW); await setCut(true, NOW); await setCheck(3, 0, true); await setCheck(4, 0, true);
	const later = new Date(NOW.getTime() + 60_000);
	await setStage(4, later);
	expect(await getState(later)).toMatchObject({ stage: 4, cut: false, stageSince: later });
	expect([await checkedItems(3), await checkedItems(4)]).toEqual([[0], []]);
});
test('setGoal', async () => { await getState(NOW); await setGoal(7200, NOW); expect((await getState(NOW)).goalSec).toBe(7200); });
test('saveSession stores exits and clears cut', async () => {
	await getState(NOW); await setCut(true, NOW);
	expect(await saveSession(one())).toMatchObject({ created: true });
	expect(await listSessions()).toMatchObject([{ stage: 3, userId: yuriy, userName: 'Юрчик', startedAt: NOW, exits }]);
	expect((await getState(NOW)).cut).toBe(false);
});
test('the same client id is saved once', async () => {
	const first = await saveSession(one());
	await setCut(true, NOW);
	expect(await saveSession(one({ exits: [{ s: 5, r: 'calm' }] }))).toEqual({ id: first.id, created: false });
	expect(await listSessions()).toHaveLength(1);
	expect((await getState(NOW)).cut).toBe(true); // повтор нічого не міняє
});
test('listSessions is oldest first; deleteSession', async () => {
	const b = await saveSession(one({ clientId: UUID2, startedAt: new Date(NOW.getTime() - 86_400_000) }));
	const a = await saveSession(one());
	expect((await listSessions()).map((x) => x.id)).toEqual([b.id, a.id]);
	expect([await deleteSession(a.id), await deleteSession(a.id)]).toEqual([true, false]);
});
test('checks toggle idempotently', async () => {
	await setCheck(3, 0, true); await setCheck(3, 0, true); await setCheck(0, 2, true); await setCheck(0, 1, true);
	expect([await checkedItems(3), await checkedItems(0)]).toEqual([[0], [1, 2]]);
	await setCheck(3, 0, false); await setCheck(3, 0, false);
	expect(await checkedItems(3)).toEqual([]);
});
test('cues accumulate per day', async () => {
	await addCue('2026-12-19', true); await addCue('2026-12-20', true); await addCue('2026-12-20', false);
	expect(await recentCues(5)).toEqual([{ date: '2026-12-19', ok: 1, total: 1 }, { date: '2026-12-20', ok: 1, total: 2 }]);
	expect(await recentCues(1)).toEqual([{ date: '2026-12-20', ok: 1, total: 2 }]);
});
```

- [ ] **Step 2: `npm run test:db` — нові тести падають.**
- [ ] **Step 3: Додати таблиці в `schema.ts`, згенерувати міграцію, додати `training_state, training_sessions, training_checks, training_cues` у `TRUNCATE` в `test/db.ts`, реалізувати `repo.ts`.** `saveSession` — `insert … on conflict (client_id) do nothing returning id`; якщо рядок не повернувся, знайти наявний за `client_id`. `addCue` — upsert з інкрементом.
- [ ] **Step 4: `npm test` і `npm run check` — зелені.**
- [ ] **Step 5: Коміт** `feat: home-alone tables and repo`.

---

### Task 4: Серверна частина сторінок

**Files:**
- Create: `src/lib/server/training/overview.ts`, `src/routes/alone/+page.server.ts`, `src/routes/alone/session/+page.server.ts`, `src/routes/alone/sessions/+page.server.ts`, `src/routes/alone/stages/+page.server.ts`
- Modify: `src/hooks.server.db.test.ts` (додати в список шляхів без сесії: `['/alone', 'GET'], ['/alone/session?/save', 'POST'], ['/alone/stages?/stage', 'POST'], ['/alone/sessions?/delete', 'POST']`)
- Test: `src/lib/server/training/overview.db.test.ts`, `src/routes/alone/page.server.db.test.ts`, `src/routes/alone/session/page.server.db.test.ts`, `src/routes/alone/stages/page.server.db.test.ts`, `src/routes/alone/sessions/page.server.db.test.ts`

**Interfaces:**
- Consumes: Task 1–3; наявні `recentWalks(now, s)` з `#lib/server/walks/repo.ts`, `people()` з `#lib/server/schedule/repo.ts`, `dogDate`, `fmtTime` з `#lib/walks/time.ts`, `sendSlack`, `config.settings`.
- Produces:

```ts
// overview.ts
export type SessionView = {
	id: number; stage: number; by: string; date: string;
	/** 'сьогодні' або 'ДД.ММ'. */ day: string;
	exits: Exit[]; longest: number; fails: number; state: SessionState;
	/** Пробна сесія (етап 0). */ probe: boolean;
};
export type Overview = {
	stage: number; goalSec: number; cut: boolean; target: number | null;
	/** Сесії поточного етапу, від старих до нових (уся історія, не лише залікові). */
	stageSessions: SessionView[];
	last: SessionView | null;
	streak: number; base: number; threshold: number | null; probes: number[];
	hint: Hint;
	/** Умови поточного етапу в порядку показу: спершу авто, потім галочки. item — номер галочки для ?/check. */
	checks: { text: string; auto: boolean; on: boolean; item: number | null }[];
	canAdvance: boolean;
	/** Три останні дні сигналів плюс сьогоднішній (навіть порожній) останнім. */
	cues: { date: string; day: string; ok: number; total: number; good: boolean }[];
	/** Час останньої сьогоднішньої прогулянки 'ГГ:ХХ' або null. */
	lastWalkToday: string | null;
	/** Ім'я іншої людини або null, якщо людина одна. */
	partner: string | null;
};
export async function overview(userId: number, now: Date): Promise<Overview>;
export async function allSessions(now: Date): Promise<SessionView[]>; // від нових до старих
```

Авто-умови за етапами (текст — із прототипу): 0 → «Поріг виміряний…» (`probesAgree`); 1 → «Не встає на ключі…» (`cuesPass`); 2–6 → «{ціль} спокійно, 3 сесії поспіль» (`streak ≥ 3`); 6 ще → «2 тижні без зривів» (`twoCleanWeeks`); 7 → немає. `canAdvance` — усі `on` і етап < 7.

Сторінки:

- `/alone` — `load` повертає `overview`. Дії: `cut` (ставить «Мінус 40%»), `cue` (поле `calm`: `'1'` або `'0'`; інше → 400 «Невірні дані.»; дата — `dogDate(now)`), `stage` (поле `stage`, ціле 0–7; інакше 400 «Невірний етап.»).
- `/alone/stages` — `load` повертає `overview`. Дії: `stage` (те саме), `check` (поля `item`, `on`; `item` має бути номером галочки поточного етапу, інакше 400 «Невірні дані.»), `goal` (поле `hours`, ціле 1–8; інакше 400 «Невірні дані.»).
- `/alone/sessions` — `load` повертає `{ sessions: allSessions }`. Дія `delete` (поле `id`; немає такої → 404 «Цієї сесії вже немає.»).
- `/alone/session` — `load` повертає `{ stage, target, base, probe, lastWalkToday, partner }` (з `overview`; `base` не округлений). Дія `save`: поля `clientId` (uuid), `stage` (0–7), `startedAt` (мілісекунди епохи), `exits` (JSON). Етап 0 приймає рівно один вихід із `fail`. Будь-яке порушення → 400 «Невірні дані сесії.». `startedAt` у майбутньому або давніший за 24 год замінюється на `now`. Після запису нової сесії Slack надсилається без очікування (той самий прийом, що в дії `walk` у `src/routes/+page.server.ts`). Відповідь: для пробної `{ ok: true, probe: true }`; інакше

```ts
{ ok: true, probe: false, summary: { session: SessionView; target: number; streak: number; effect: string; quip: string; partner: string | null } }
```

Підсумок рахується з бази після запису: `streak` і `twoFails` — за заліковими сесіями етапу цієї сесії відносно поточного `stageSince`; якщо етап сесії не збігається з поточним, `streak` 0.

- [ ] **Step 1: Написати тести, що падають** (у кожному файлі `beforeEach`: `resetDb`, двоє людей `Юрчик` і `Світланка`, `vi.mock` для `sendSlack` як у `src/routes/page.server.db.test.ts`)

```ts
// overview.db.test.ts
test('empty start', async () => {
	expect(await overview(yuriy, NOW)).toMatchObject({ stage: 0, target: null, stageSessions: [], last: null, streak: 0, base: 10, threshold: null, canAdvance: false, partner: 'Світланка', lastWalkToday: null });
});
test('a single user has no partner', async () => { /* resetDb + один addUser */ expect((await overview(only, NOW)).partner).toBeNull(); });
test('stage 3 with history', async () => {
	// setStage(3, 10 днів тому); три сесії етапу 3: c120, c125, c130 (3, 2, 1 день тому)
	const o = await overview(yuriy, NOW);
	expect(o).toMatchObject({ stage: 3, target: 120, streak: 3, base: 130, hint: { kind: 'checks' }, canAdvance: false });
	expect(o.checks).toEqual([{ text: '2 хв спокійно, 3 сесії поспіль', auto: true, on: true, item: null }, { text: 'Після повернення заспокоюється менш ніж за 1 хв', auto: false, on: false, item: 0 }]);
	expect(o.last).toMatchObject({ longest: 130, fails: 0, state: 'С', by: 'Юрчик', probe: false });
	await setCheck(3, 0, true);
	expect(await overview(yuriy, NOW)).toMatchObject({ canAdvance: true, hint: { kind: 'advance' } });
});
test('going back a stage does not count old sessions but still shows them', async () => {
	// ті самі три сесії етапу 3, галочка стоїть; потім setStage(4, 12 год тому), setStage(3, NOW)
	const o = await overview(yuriy, NOW);
	expect(o).toMatchObject({ stage: 3, streak: 0, canAdvance: false, base: 130 });
	expect(o.stageSessions).toHaveLength(3);
	expect(o.checks.every((c) => !c.on)).toBe(true);
});
test('probes give the threshold and the stage 0 condition', async () => {
	// дві пробні сесії етапу 0: f28, f33
	expect(await overview(yuriy, NOW)).toMatchObject({ threshold: 28, probes: [28, 33], base: 28 * 0.8 });
	expect((await overview(yuriy, NOW)).checks[0]).toMatchObject({ auto: true, on: true });
});
test('day labels', async () => { /* сесія сьогодні й сесія 2026-12-13 */ expect((await allSessions(NOW)).map((s) => s.day)).toEqual(['сьогодні', '13.12']); });

// alone/page.server.db.test.ts
test('cut, cue and stage actions', async () => {
	await actions.cut(event(user)); expect((await getState(new Date())).cut).toBe(true);
	await actions.cue(event(user, { calm: '1' })); await actions.cue(event(user, { calm: '0' }));
	expect((await recentCues(1))[0]).toMatchObject({ ok: 1, total: 2 });
	expect(await actions.stage(event(user, { stage: '4' }))).toEqual({ ok: true });
	expect((await getState(new Date())).stage).toBe(4);
});
test.each([{ stage: '8' }, { stage: '-1' }, { stage: '2.5' }, {}])('stage rejects %o', async (f) => {
	expect(await actions.stage(event(user, f as Record<string, string>))).toMatchObject({ status: 400, data: { message: 'Невірний етап.' } });
});
test.each([{ calm: '2' }, {}])('cue rejects %o', async (f) => {
	expect(await actions.cue(event(user, f as Record<string, string>))).toMatchObject({ status: 400 });
	expect(await recentCues(1)).toEqual([]);
});

// alone/session/page.server.db.test.ts
const good = () => ({ clientId: UUID, stage: '3', startedAt: String(Date.now() - 600_000), exits: '[{"s":35,"r":"calm"},{"s":70,"r":"fail"},{"s":35,"r":"calm"}]' });
test('save stores the session, answers with a summary and notifies Slack once', async () => {
	await setStage(3, new Date(Date.now() - 86_400_000));
	const r = await actions.save(event(user, good()));
	expect(r).toMatchObject({ ok: true, probe: false, summary: { target: 120, streak: 0, effect: 'Лічильник «3 поспіль» почнеться заново.', partner: 'Світланка', session: { longest: 35, fails: 1, state: 'З', day: 'сьогодні', by: 'Юрчик' } } });
	await vi.waitFor(() => expect(vi.mocked(sendSlack)).toHaveBeenCalledTimes(1));
	expect(vi.mocked(sendSlack).mock.calls[0][0]).toMatch(/^🏠 Сам удома · Юрчик · етап 3 · найдовший вихід 35 с · виходів 3, зривів 1 · /);
	expect(await actions.save(event(user, good()))).toMatchObject({ ok: true, summary: { session: { longest: 35 } } });
	expect(await listSessions()).toHaveLength(1);
	expect(vi.mocked(sendSlack)).toHaveBeenCalledTimes(1);
});
test('save does not wait for Slack', async () => { vi.mocked(sendSlack).mockReturnValue(new Promise(() => {})); expect(await actions.save(event(user, good()))).toMatchObject({ ok: true }); });
test('a probe session', async () => {
	expect(await actions.save(event(user, { ...good(), stage: '0', exits: '[{"s":28,"r":"fail"}]' }))).toEqual({ ok: true, probe: true });
	await vi.waitFor(() => expect(vi.mocked(sendSlack).mock.calls[0][0]).toBe('🏠 Сам удома · Юрчик · пробний вихід: 28 с до першого гавкоту.'));
});
test('a start time from a wrong clock is replaced by now', async () => {
	await actions.save(event(user, { ...good(), startedAt: String(Date.now() + 9e9) }));
	expect(Math.abs((await listSessions())[0].startedAt.getTime() - Date.now())).toBeLessThan(5000);
});
test.each([
	{ clientId: 'nope' }, { stage: '8' }, { stage: '' }, { startedAt: 'yesterday' }, { exits: '[]' }, { exits: 'x' }, { exits: '[{"s":0,"r":"calm"}]' },
	{ exits: '[{"s":43201,"r":"calm"}]' }, { exits: '[{"s":5,"r":"ok"}]' }, { stage: '0' }, { stage: '0', exits: '[{"s":28,"r":"calm"}]' }
])('save rejects %o', async (over) => {
	expect(await actions.save(event(user, { ...good(), ...over }))).toMatchObject({ status: 400, data: { message: 'Невірні дані сесії.' } });
	expect(await listSessions()).toEqual([]);
	expect(vi.mocked(sendSlack)).not.toHaveBeenCalled();
});
test('load gives the snapshot for the live session', async () => {
	expect(await load(event(user))).toMatchObject({ stage: 0, target: null, base: 10, probe: true, partner: 'Світланка' });
});

// alone/stages/page.server.db.test.ts
test('check toggles a manual condition of the current stage', async () => {
	await setStage(3, new Date());
	expect(await actions.check(event(user, { item: '0', on: '1' }))).toEqual({ ok: true });
	expect(await checkedItems(3)).toEqual([0]);
	await actions.check(event(user, { item: '0', on: '0' }));
	expect(await checkedItems(3)).toEqual([]);
});
test.each([{ item: '1', on: '1' }, { item: 'x', on: '1' }, { item: '0', on: 'yes' }, {}])('check rejects %o', async (f) => {
	await setStage(3, new Date());
	expect(await actions.check(event(user, f as Record<string, string>))).toMatchObject({ status: 400 });
});
test('goal accepts 1–8 hours', async () => {
	expect(await actions.goal(event(user, { hours: '2' }))).toEqual({ ok: true });
	expect((await getState(new Date())).goalSec).toBe(7200);
	for (const hours of ['0', '9', '1.5', '']) expect(await actions.goal(event(user, { hours }))).toMatchObject({ status: 400 });
});

// alone/sessions/page.server.db.test.ts
test('delete removes a session; a missing one is 404', async () => {
	const { id } = await saveSession(/* одна сесія */);
	expect(await actions.delete(event(user, { id: String(id) }))).toEqual({ ok: true });
	expect(await actions.delete(event(user, { id: String(id) }))).toMatchObject({ status: 404, data: { message: 'Цієї сесії вже немає.' } });
	expect(await actions.delete(event(user, { id: 'x' }))).toMatchObject({ status: 404 });
});
```

- [ ] **Step 2: `npm run test:db` — нові тести падають.**
- [ ] **Step 3: Реалізувати `overview.ts` і чотири `+page.server.ts`.** Спільний розбір поля `stage` винести в `overview.ts` або сусідній файл, щоб `/alone` і `/alone/stages` не дублювали його.
- [ ] **Step 4: `npm test` і `npm run check` — зелені.**
- [ ] **Step 5: Коміт** `feat: home-alone server pages`.

---

### Task 5: Головний екран розділу й вхід із меню

**Files:**
- Create: `src/routes/alone/+page.svelte`, `src/lib/components/StageSteps.svelte`, `src/lib/components/SessionBars.svelte`, `src/lib/components/AloneLinks.svelte`, `static/home-alone.png` (копія `docs/prototype/kevin.png`)
- Modify: `src/lib/components/ProfileMenu.svelte`

**Interfaces:**
- Consumes: `Overview`, `SessionView` (Task 4); `STAGES`, `fmtDuration`, `rangeOf` (Task 1); `STAGE_QUIP` (Task 2); дії `?/cut`, `?/cue`, `?/stage` сторінки `/alone`.
- Produces:
  - `StageSteps.svelte` — пропс `stage: number`; вісім сходинок-посилання на `/alone/stages` (висота сходинки `16 + n × 3` px), `aria-label="Усі етапи"`.
  - `SessionBars.svelte` — пропси `sessions: SessionView[]` (до 10 останніх бере сам), `target: number`; стовпчики як у `drawChart()` прототипу, займають усю висоту контейнера (висота береться з `clientHeight` після монтування й при зміні розміру); тап по стовпчику вибирає його; рядок-підпис під стовпчиками ховається, якщо під стовпчики лишилося менше 80 px.
  - `AloneLinks.svelte` — три посилання «Сесії», «Етапи й умови», «Правила» (`/alone/sessions`, `/alone/stages`, `/alone/rules`).
  - Ключ `localStorage` `'rutik:alone-seen'` (значення `'1'`): його ставить `/alone/+page.svelte` при монтуванні, читає `ProfileMenu.svelte`.

- [ ] **Step 1: `ProfileMenu.svelte`.** Між «Графік» та «Історія» — посилання «Сам удома» на `/alone` з круглим зображенням `/home-alone.png` 36×36 (`alt=""`). Поки ключа `'rutik:alone-seen'` немає (читати в `$effect`, бо на сервері `localStorage` немає): кнопка-аватар має жовту обвідку (`box-shadow: 0 0 0 3px var(--petal)`) і крапку 16 px у правому верхньому куті, `aria-label` доповнюється «, є нове»; пункт меню має мітку «нове» (жовта пігулка, 12 px). Недоступний `localStorage` — позначки просто немає.
- [ ] **Step 2: `/alone/+page.svelte`** за функцією `viewTrain()` прототипу: шапка («← Головна» на `/`, заголовок «Сам удома»), `StageSteps`, далі за `STAGES[stage].kind`:
  - `exits`: картка останньої сесії, рядок за `data.hint` (rollback → рамка з формами `?/cut` «Мінус 40% часу» і `?/stage` зі `stage − 1` «Етап назад»; advance → рамка з формою `?/stage` зі `stage + 1` «Перейти на етап N»; checks → фраза з посиланням на `/alone/stages`; plateau, cut, quip → текст), `SessionBars` або картка «Динаміка» без сесій, унизу посилання-кнопка `.btn-primary` «Почати сесію» на `/alone/session` і `AloneLinks`.
  - `probe`: картка порогу, фраза, «Як міряти поріг», «Пробний вихід» на `/alone/session`.
  - `cues`: картка «N з M сьогодні», фраза, три останні дні й список «Щодня» (рядок прогулянки: «сьогодні о {час}» або «сьогодні ще не було»), унизу дві кнопки-форми `?/cue` з `use:enhance`; тут `.btn-primary` немає.
  - Тексти рамок і фраз — дослівно з `slot()` прототипу; текст plateau і cut — зі специфікації.
  - Сторінка — колонка на всю висоту вікна (`min-height: 100dvh` уже дає `.column`), середній блок розтягується (`flex: 1; min-height: 0`), нижній притиснутий донизу.
- [ ] **Step 3: `npm run check` — 0 помилок, 0 попереджень; `npm test` зелений.**
- [ ] **Step 4: Коміт** `feat: home-alone dashboard and menu entry`.

---

### Task 6: Жива сесія й підсумок

**Files:**
- Create: `src/lib/training/live.ts`, `src/routes/alone/session/+page.svelte`
- Test: `src/lib/training/live.test.ts`

**Interfaces:**
- Consumes: `nextExit`, `Exit`, `ExitResult` (Task 1); `quipOut` (Task 2); `load` і `?/save` сторінки `/alone/session` (Task 4).
- Produces:

```ts
export const LIVE_KEY = 'rutik:alone-live';
export type Live = {
	clientId: string; stage: number; probe: boolean; base: number; target: number | null;
	startedAt: number; exits: Exit[];
	/** Вихід триває: t0 — момент натискання (мс), goal — план у секундах (0 для пробного). */
	out: { t0: number; goal: number; why: string } | null;
	/** Початок паузи після останнього виходу (мс) або null. */
	restAt: number | null;
};
export function startLive(a: { clientId: string; stage: number; probe: boolean; base: number; target: number | null; now: number }): Live;
/** «Я за дверима»: план береться з nextExit(base, target, exits). */
export function goOut(live: Live, now: number): Live;
/** Повернення: тривалість = max(1, round((now − t0) / 1000)); без запущеного виходу повертає live як є. */
export function comeBack(live: Live, result: ExitResult, now: number): Live;
export function cancelExit(live: Live): Live;
/** Секунди запущеного виходу (≥ 0) або 0. */
export function outSec(live: Live, now: number): number;
/** Рядок зі сховища → стан; null для порожнього, зіпсованого чи неповного запису. */
export function parseLive(raw: string | null): Live | null;
```

- [ ] **Step 1: Написати тести, що падають**

```ts
const T = 1_800_000_000_000;
const fresh = () => startLive({ clientId: 'abc', stage: 3, probe: false, base: 65, target: 120, now: T });
test('a session step by step', () => {
	let l = goOut(fresh(), T + 1000);
	expect(l.out).toEqual({ t0: T + 1000, goal: 35, why: 'розминка: половина минулого рекорду' });
	expect(outSec(l, T + 13_400)).toBe(12);
	l = comeBack(l, 'calm', T + 36_400);
	expect(l).toMatchObject({ exits: [{ s: 35, r: 'calm' }], out: null, restAt: T + 36_400 });
	expect(goOut(l, T + 90_000).out?.goal).toBe(70);
});
test('a clock that went backwards still records one second', () => { expect(comeBack(goOut(fresh(), T), 'fail', T - 5000).exits).toEqual([{ s: 1, r: 'fail' }]); });
test('cancelExit drops the running exit only', () => {
	const l = comeBack(goOut(fresh(), T), 'calm', T + 30_000);
	expect(cancelExit(goOut(l, T + 60_000))).toEqual(l);
});
test('comeBack without a running exit changes nothing', () => { const l = fresh(); expect(comeBack(l, 'calm', T)).toBe(l); });
test('a probe has no plan', () => {
	expect(goOut(startLive({ clientId: 'p', stage: 0, probe: true, base: 10, target: null, now: T }), T).out).toEqual({ t0: T, goal: 0, why: '' });
});
test('parseLive round-trips', () => { const l = goOut(fresh(), T); expect(parseLive(JSON.stringify(l))).toEqual(l); });
test.each([null, '', 'x', '[]', '{}', '{"clientId":"a"}', JSON.stringify({ ...fresh(), exits: [{ s: 0, r: 'calm' }] }), JSON.stringify({ ...fresh(), exits: 'no' }), JSON.stringify({ ...fresh(), out: { t0: 'x' } })])('parseLive rejects %s', (raw) => {
	expect(parseLive(raw)).toBeNull();
});
```

- [ ] **Step 2: `npm run test:unit` — нові тести падають.**
- [ ] **Step 3: Реалізувати `live.ts`.**
- [ ] **Step 4: `/alone/session/+page.svelte`** за `viewSession()` і `viewSummary()` прототипу:
  - При монтуванні: `parseLive(localStorage[LIVE_KEY])`; якщо є — продовжити; якщо немає — `startLive` з `data` і `crypto.randomUUID()`; пробна сесія одразу `goOut`. Кожна зміна стану записується в `localStorage` (помилки сховища ігноруються).
  - Фаза «до виходу / між виходами»: список «Перед початком» (лише до першого виходу; рядок прогулянки: «Прогулянка з нюханням була {час}» або «Прогулянки сьогодні ще не було»), тривалість і пояснення з `nextExit`, пауза (оновлюється раз на секунду), «Я за дверима», після першого виходу «Завершити сесію». «Скасувати» в шапці стирає `LIVE_KEY` і веде на `/alone`.
  - Фаза «вихід»: «План: {тривалість}», таймер `fmtClock(outSec)` (інтервал 250 мс; час завжди рахується з `Date.now()`), фраза `quipOut(кількість виходів)`; коли `outSec ≥ goal` — зелений таймер, текст «час вийшов: заходьте так, ніби нічого не сталося» і один раз `navigator.vibrate?.(200)`; три кнопки оцінки, «Скасувати цей вихід». Пробна: одна кнопка «Почала гавкати, повертаюся», яка робить `comeBack(…, 'fail')` і одразу надсилає сесію.
  - «Завершити сесію»: `fetch`-надсилання форми `?/save` через `use:enhance` із прихованими полями `clientId`, `stage`, `startedAt`, `exits`. Успіх: стерти `LIVE_KEY`; пробна → `goto('/alone')`; інакше показати підсумок із `form.summary` (стан сесії, найдовший вдалий, три плитки, виходи, `effect`, `quip`, рядок про Slack з `partner`, кнопка `.btn-primary` «Готово» на `/alone`). Збій: рядок «Не вдалося зберегти. Спробуйте ще раз.» (`role="status"`), стан у телефоні лишається.
  - На кожній фазі рівно одна `.btn-primary`.
- [ ] **Step 5: `npm test` і `npm run check` — зелені.**
- [ ] **Step 6: Коміт** `feat: home-alone live session`.

---

### Task 7: «Сесії», «Етапи», «Правила»

**Files:**
- Create: `src/routes/alone/sessions/+page.svelte`, `src/routes/alone/stages/+page.svelte`, `src/routes/alone/rules/+page.svelte`

**Interfaces:**
- Consumes: `allSessions` через `load` (Task 4), `Overview`, дії `?/delete`, `?/stage`, `?/check`, `?/goal`; `STAGES`, `fmtDuration`, `rangeOf`, `targetOf` (Task 1).
- Produces: три сторінки; нових експортів немає.

- [ ] **Step 1: `/alone/sessions`** за `viewJournal()` прототипу: шапка («← Назад» на `/alone`, «Сесії»), легенда «С: спокійна · Н: напружена, без гавкоту · З: зрив», рядки від нових до старих. Рядок — `<details>`: у згорнутому вигляді день, «етап N», найдовший вдалий, «виходів N, невдалих N · {хто}», кружечок стану; пробна сесія: «пробний вихід · {тривалість} до гавкоту», без кружечка. У розгорнутому — виходи пігулками й форма `?/delete` з кнопкою «Видалити сесію» (`.btn-danger`, `use:enhance`). Порожньо: «Ще немає сесій. Рутік не проти.»
- [ ] **Step 2: `/alone/stages`** за `viewStages()` прототипу: пояснення про ручну зміну етапу, вісім `<details>`; поточний розгорнутий і містить «Умови переходу на етап N+1» з `data.checks` (авто — з міткою «рахується само», не натискаються; галочки — кнопки-форми `?/check` з `use:enhance`) і кнопку «Перейти на етап N+1», якщо `data.canAdvance`. У кожному іншому — форма `?/stage` з кнопкою «Повернутися на етап N» або «Перейти на етап N»; після успіху `goto('/alone')`. У картці етапу 6 — `<select>` 1–8 год у формі `?/goal`, що надсилається при зміні; підпис «Ваша звична тривалість відходу».
- [ ] **Step 3: `/alone/rules`** — статичний текст із `viewRules()` прототипу, чотири блоки.
- [ ] **Step 4: `npm run check` — 0 помилок, 0 попереджень; `npm test` зелений; `npm run build` проходить.**
- [ ] **Step 5: Коміт** `feat: home-alone sessions, stages and rules pages`.

---

## Після всіх завдань (робить ведучий, не субагент)

1. Підняти застосунок локально на чернетковій базі (два акаунти, кілька сесій етапу 3, виміри порогу, сигнали) і зняти скриншоти в headless Chrome при 360×660 і 390×660: `/alone` на етапах 0, 1, 3 (зі звичайною фразою, з рамкою про два зриви, з рамкою «Перейти»), `/alone/session` у трьох фазах, підсумок, меню з позначкою «нове». Перевірити, що `scrollHeight` не перевищує висоту вікна.
2. Пройти одну сесію кліками до запису й перевірити рядок у базі.
3. Виправити знайдене, прогнати `npm test`, `npm run check`, `npm run build`.

## Розгортання (лише за словом власника)

`git push origin main`, потім `./scripts/deploy.sh`. Міграція застосується при старті й створить порожні таблиці; заповнювати нічого не треба. Поточний етап після розгортання — 0; власник виставляє свій у «Етапи й умови».
