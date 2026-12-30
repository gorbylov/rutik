// Випадкові історії зі сталим зерном: поділ, ще кілька дій, далі день за днем. Половини мають поводитися, як одна серія.
import { expect, test } from 'vitest';
import { addDays } from '../walks/time';
import { linked } from './chain';
import { clockOf } from './dates';
import { bookVisit, type Change, deleteFrom, editSeries, openedForm, type Scope, shiftNext, thisAllowed } from './edit';
import { setStart } from './form';
import { parseSeries } from './input';
import { occurrences, sortKey } from './recurrence';
import { dueReminders } from './reminders';
import { agenda, coveredInChain, isDue, pendingOf } from './status';
import { applied, dose, rec, series } from './testkit';
import type { Dose, LocalNow, Occurrence, Rec, Series, SeriesInput } from './types';

const RUNS = Number(process.env.FUZZ_RUNS ?? 100);
const FROM = Number(process.env.FUZZ_FROM ?? 0);
const DAYS_AHEAD = 14;

/** Лінійний генератор: той самий номер історії завжди дає ту саму історію. */
function random(seed: number) {
	let x = seed * 7919 + 17;
	const next = () => (x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff) / 0x80000000;
	for (let i = 0; i < 5; i++) next();
	return { chance: (p: number) => next() < p, below: (n: number) => Math.floor(next() * n), pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] };
}
type Random = ReturnType<typeof random>;

const later = (now: LocalNow, min: number): LocalNow => ({ date: addDays(now.date, Math.floor((now.min + min) / 1440)), min: (now.min + min) % 1440 });
const face = (o: Occurrence) => `${o.date} ${o.time ?? ''}`;
const waiting = (list: Series[], now: LocalNow) => list.flatMap((s) => pendingOf(s, now) ?? []);
const records = (list: Series[]) => list.flatMap((s) => s.doses.map((d) => `${d.givenDate} ${d.givenAt} ${d.note}`)).sort();
const record = (list: Series[], o: Occurrence, d: Partial<Dose>) =>
	linked(list.map((s) => (s.id === o.seriesId ? { ...s, doses: [...s.doses, dose(o.keyDate, { keyIdx: o.keyIdx, ...d })] } : s)));

function start(r: Random): { list: Series[]; now: LocalNow } {
	const now = { date: addDays('2026-12-10', r.below(20)), min: r.pick([540, 600, 1230, 1350]) };
	const freq = r.pick(['day', 'day', 'week', 'week', 'month'] as const);
	const s = series({
		kind: r.pick(['pill', 'vaccine'] as const),
		start: addDays(now.date, -r.below(freq === 'month' ? 70 : freq === 'week' ? 25 : 7)),
		times: r.pick([[], [], ['08:00'], ['21:00'], ['08:00', '20:00']]),
		rec: rec({ freq, n: r.pick([1, 1, 2]), weekdays: freq === 'week' ? r.pick([[0], [2], [0, 3]]) : [], end: r.pick<Rec['end']>([{ type: 'never' }, { type: 'never' }, { type: 'count', count: 9 }]) }),
		notify: r.pick([[0], [0, 1440]])
	});
	s.doses = occurrences([s], s.start, now.date).filter((o) => isDue(o, now) && r.chance(0.7)).map((o) => dose(o.keyDate, { keyIdx: o.keyIdx, givenDate: o.date }));
	return { list: [s], now };
}

/** Скільки записів before зникло. */
function lost(before: Series[], after: Series[]): number {
	const rest = records(after);
	return records(before).filter((x) => {
		const i = rest.indexOf(x);
		if (i >= 0) rest.splice(i, 1);
		return i < 0;
	}).length;
}
/** Текст історії потрібен лише тоді, коли властивість порушено: складати його щоразу дорого. */
function hold(ok: boolean, what: string, info: () => unknown): void {
	if (!ok) expect.fail(`${what}: ${JSON.stringify(info())}`);
}

/** move — на скільки днів людина переносить дату. */
type Act = { name: string; move?: number; run: (list: Series[], o: Occurrence, now: LocalNow) => Series[] | null };
const change = (list: Series[], o: Occurrence, fn: (s: Series) => Change | null) => {
	const c = fn(list.find((s) => s.id === o.seriesId)!);
	return c && applied(list, o.seriesId, c);
};
const save = (name: string, patch: (f: SeriesInput) => SeriesInput, scope: Scope): Act => ({
	name: `${name}, ${scope}`,
	run: (list, o, now) => change(list, o, (s) => {
		const form = openedForm(s, o);
		const parsed = parseSeries(JSON.stringify(patch(form)), form);
		return parsed.ok && (scope !== 'this' || thisAllowed(s, o, parsed.value)) ? editSeries(s, o, parsed.value, scope, now) : null;
	})
});
const note = (scope: Scope) => save('примітка', (f) => ({ ...f, note: `${f.note}+` }), scope);

/** Дії з однією подією: від поділу не залежать. */
function single(r: Random, now: LocalNow): Act {
	const move = r.pick([-3, -1, 1, 2]);
	const visit = [addDays(now.date, r.pick([0, 1, 3])), r.pick([null, '10:00'])] as const;
	const give: Act = { name: 'дано', run: (list, o) => (o.dose ? null : record(list, o, { givenDate: now.date, givenAt: clockOf(now) })) };
	return r.pick<Act>([
		give,
		give,
		{ name: `візит ${visit}`, run: (list, o) => (o.dose ? null : change(list, o, (s) => bookVisit(s, o, ...visit, now))) },
		{ name: 'видалити цю', run: (list, o) => (o.dose ? null : change(list, o, (s) => deleteFrom(s, o, 'this', now))) },
		{ ...save(`дата ${move}`, (f) => setStart(f, addDays(f.start, move)), 'this'), move }
	]);
}
/** Дії з усією половиною. */
function wide(r: Random): Act {
	const scope = r.pick<Scope>(['next', 'all']);
	const move = r.pick([-7, -2, -1, 1, 2, 7]);
	const times = r.pick([[], ['07:00'], ['22:00'], ['08:00', '20:00']]);
	const shift = { ...save(`дата ${move}`, (f) => setStart(f, addDays(f.start, move)), scope), move };
	return r.pick<Act>([
		shift,
		shift,
		save(`години ${times}`, (f) => ({ ...f, times }), scope),
		note(scope),
		{ name: 'відлічити', run: (list, o, now) => (o.dose ? change(list, o, (s) => shiftNext(s, o, o.dose!.givenDate, now)) : null) }
	]);
}

const events = (list: Series[], now: LocalNow) => occurrences(list, addDays(now.date, -12), addDays(now.date, 25)).filter((o) => !o.orphan);

/** Ту саму сьогоднішню порцію покажуть і попросять сьогодні ж, лише пізніше. Події, які веде вже інша половина, не рахуються. */
function laterToday(due: Occurrence, list: Series[], now: LocalNow): boolean {
	const hours = list.find((s) => s.id === due.seriesId)!.times;
	const rows = agenda(list, now, null).days.find((d) => d.date === now.date)?.rows ?? [];
	return due.date === now.date && rows.some(({ o, status }) => status === 'plan' && (o.time === due.time || !hours.includes(o.time ?? '')));
}

/**
 * Людина сама перенесла майбутню подію на минулий час після простроченої, а за неї вже дали (її записали раніше або
 * закрила доза пізнішої). Остання подія, що настала, закрита, тож давніша не чекає: так і в серії без поділу.
 */
function overtaken(due: Occurrence, o: Occurrence, act: Act, next: Series[], now: LocalNow): boolean {
	if (!act.move || isDue(o, now)) return false;
	const to = addDays(o.date, act.move);
	const closed = (x: Occurrence) => !!x.dose || coveredInChain(next.find((s) => s.id === x.seriesId)!, x);
	return events(next, now).some((x) => x.date === to && isDue(x, now) && sortKey(x) >= sortKey(due) && closed(x));
}

/**
 * Подія на ту саму дату, що й дана, але на пізнішу годину: в одній серії про неї просять (людина сама поставила дві
 * на один день), а доза іншої половини закриває весь день.
 */
const evening = (given: Occurrence, o: Occurrence) => !!o.time && given.date === o.date && sortKey(given) <= sortKey(o) && given.keyDate !== o.keyDate;
function closedByOtherHalf(o: Occurrence, list: Series[], now: LocalNow): boolean {
	const all = events(list, now);
	return all.some((x) => !x.dose && face(x) === face(o) && all.some((y) => y.dose && y.seriesId !== x.seriesId && evening(y, x)));
}

/** Моменти, коли щось може змінитися: години подій і 09:00 кожного дня. */
function* ticks(from: LocalNow): Generator<LocalNow> {
	yield from;
	for (let day = 0; day <= DAYS_AHEAD; day++) for (const min of [0, 420, 480, 540, 600, 1200, 1260, 1320]) if (day || min > from.min) yield { date: addDays(from.date, day), min };
}

test('поділ заради примітки нічого не міняє, хоч що роблять з подіями далі', () => {
	let compared = 0;
	histories: for (let run = FROM; run < FROM + RUNS; run++) {
		const r = random(run);
		let { list, now } = start(r);
		let whole = list;
		const log: unknown[] = [{ start: list[0], now }];
		for (let step = 0; step < 4; step++) {
			const all = events(whole, now);
			if (!all.length) break;
			const o = r.pick(all);
			const twin = events(list, now).filter((x) => face(x) === face(o) && !!x.dose === !!o.dose);
			// Дві події в одну мить: котра з них відповідає котрій, не вгадати.
			if (twin.length !== 1 || all.filter((x) => face(x) === face(o)).length !== 1) break;
			const split = step === 0 || r.chance(0.3);
			const act = split ? note('next') : single(r, now);
			const next = act.run(list, twin[0], now);
			const nextWhole = split ? whole : act.run(whole, o, now);
			log.push({ split, act: act.name, o: face(o), now: clockOf(now) });
			if (!next || !nextWhole) continue;
			[list, whole] = [next, nextWhole];
			for (const t of ticks(now)) {
				const [parts, one] = [list, whole].map((x) => waiting(x, t).map(face).join());
				// Далі ця історія вже не однакова.
				if (!parts && one && whole[0].times.length <= 1 && closedByOtherHalf(waiting(whole, t)[0], list, t)) continue histories;
				hold(parts === one, `о ${clockOf(t)} просить ${parts || 'нічого'}, а без поділу ${one || 'нічого'}`, () => ({ run, log }));
				compared++;
			}
			now = later(now, r.pick([0, 30, 600, 1440, 2880]));
		}
	}
	expect(compared).toBeGreaterThan(RUNS * 50);
}, 60_000);

test('хоч які зміни: одне прохання на дозу, прострочене не зникає, записи цілі', () => {
	let splits = 0;
	for (let run = FROM; run < FROM + RUNS; run++) {
		const r = random(run + 1_000_000);
		let { list, now } = start(r);
		const log: unknown[] = [{ start: list[0], now }];
		for (let step = 0; step < 5; step++) {
			const all = events(list, now);
			if (!all.length) break;
			const [due] = waiting(list, now);
			const o = due && r.chance(0.3) ? due : r.pick(all);
			const act = step === 0 ? note('next') : r.chance(0.5) ? wide(r) : single(r, now);
			const next = act.run(list, o, now);
			log.push({ act: act.name, o: [o.seriesId, o.keyDate, o.keyIdx, face(o)], now: clockOf(now), done: !!next });
			if (!next) continue;
			const info = () => ({ run, log, list });
			hold(!lost(list, next), 'зник запис', info);
			const gave = records(next).length > records(list).length;
			const [still] = waiting(next, now);
			// Подія іншої половини, якої не чіпали, чекає далі, хіба що замість неї чекає відкрита або за неї щойно дали.
			hold(!due || due.seriesId === o.seriesId || gave || !!still || laterToday(due, next, now) || overtaken(due, o, act, next, now), 'прострочене зникло', info);
			list = next;
			splits = Math.max(splits, list.length);
			now = later(now, r.pick([0, 30, 600, 1440, 2880]));
		}
		// Далі людина дає все, про що просять, о наступній перевірці.
		const info = () => ({ run, log, list });
		const gaveOn = new Map<string, Occurrence>();
		for (const t of ticks(now)) {
			const asked = waiting(list, t);
			hold(asked.length <= 1, `о ${clockOf(t)} просять двічі`, info);
			const urgent = dueReminders(list, t).filter((x) => x.reminder === '0' || x.reminder.startsWith('late'));
			hold(new Set(urgent.map((x) => x.dueAt)).size <= 1, `о ${clockOf(t)} Slack просить двічі`, info);
			const ahead = dueReminders(list, t).filter((x) => x.reminder === '1440').map((x) => x.dueAt.slice(0, 10));
			if (list.every((s) => s.times.length <= 1 && !s.overrides.length)) hold(new Set(ahead).size === ahead.length, `о ${clockOf(t)} «завтра» двічі`, info);
			if (!asked.length || r.chance(0.2)) continue;
			const [o] = asked;
			if (list.every((s) => s.times.length <= 1)) {
				// Одна порція на день: удруге за ту саму добу про неї не просять.
				const first = gaveOn.get(o.date);
				hold(!first || (first.seriesId === o.seriesId && evening(first, o)), `о ${clockOf(t)} просять удруге за ${o.date}`, info);
				gaveOn.set(o.date, o);
			}
			list = record(list, o, { givenDate: t.date, givenAt: clockOf(t) });
			hold(!waiting(list, t).length, `о ${clockOf(t)} після запису просять ще`, info);
		}
	}
	expect(splits).toBeGreaterThan(2);
}, 60_000);
