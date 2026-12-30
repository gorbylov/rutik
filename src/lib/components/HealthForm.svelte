<script lang="ts">
	// Форма нової чи відкритої події. Стан завжди придатний: недописану дату чи число в нього не беремо,
	// а надіслати їх не дасть перевірка полів у браузері.
	import { enhance, type SubmitFunction } from '$app/forms';
	import type { HealthDone, Send } from '#lib/client/healthReply.ts';
	import { fmtDate } from '#lib/health/dates.ts';
	import { applyPreset, blankForm, MAX_TIMES, modeText, nextTime, notifyOptions, notifyText, type Preset, presetOf, presetsFor, presetText, previewDates, setFreq, setStart, setTimes, thisOnly, unitText } from '#lib/health/form.ts';
	import { isDate, isTime, parseSeries } from '#lib/health/input.ts';
	import { monthModes } from '#lib/health/recurrence.ts';
	import type { End, Kind, MonthMode, Rec, SeriesInput } from '#lib/health/types.ts';
	import type { EventView } from '#lib/server/health/actions.ts';
	import { DAY_FULL, DAY_SHORT } from '#lib/walks/schedule.ts';
	import { addDays } from '#lib/walks/time.ts';
	import { untrack } from 'svelte';
	import HealthKey from './HealthKey.svelte';
	import HealthScope from './HealthScope.svelte';
	import Segments from './Segments.svelte';
	import StepTitle from './StepTitle.svelte';

	let { event, today, busy, error, send, saved, oncancel }: {
		event: EventView | null; today: string; busy: boolean; error: string;
		send: Send; saved: (text: string) => (reply: HealthDone, here: boolean) => void; oncancel: () => void;
	} = $props();

	const KINDS = [['pill', '💊 таблетка'], ['vaccine', '💉 вакцина']] as const;
	const FREQS = ['day', 'week', 'month', 'year'] as const;
	const MIN_DATE = '2000-01-01';
	const MAX_DATE = '2100-12-31';

	/** Форма, з якою подію відкрили: за нею сервер бачить, чи не змінив серію хтось інший. */
	const opened = untrack(() => event?.form);
	let f: SeriesInput = $state.raw(opened ?? untrack(() => blankForm('pill', today)));
	// Форма, якою вона була, коли востаннє міняли саме правило. Від неї рахується правило для нової дати,
	// щоб проміжні дати під час набору не лишали сліду.
	let ruled = untrack(() => f);
	/** Людина відкрила «Налаштувати…»: панель не зникає, навіть якщо правило збіглося з готовим. */
	let custom = $state(false);
	let tried = $state(false);
	/** Форму заповнено, питаємо, що саме змінити. */
	let asking = $state(false);

	const preset = $derived(custom ? 'custom' : presetOf(f));
	const timed = $derived(f.times.length > 0);
	const notices = $derived(notifyOptions(timed));
	const parsed = $derived(parseSeries(JSON.stringify(f), opened));
	const series = $derived(parsed.ok ? JSON.stringify(parsed.value) : '');
	const problem = $derived(tried && !parsed.ok ? parsed.message : error);
	const preview = $derived(previewDates(f, event && opened ? { form: opened, keyDate: event.key.keyDate } : undefined));
	const modes = $derived.by(() => {
		const possible = monthModes(f.start);
		// Подію перенесли туди, де режим серії неможливий: його видно й можна лишити.
		return f.rec && !possible.includes(f.rec.mode) ? [...possible, f.rec.mode] : possible;
	});

	function setRule(next: SeriesInput) {
		f = next;
		ruled = next;
	}
	function tune(patch: Partial<Rec>) {
		custom = true;
		if (f.rec) setRule({ ...f, rec: { ...f.rec, ...patch } });
	}
	function chooseKind(kind: Kind) {
		if (event) f = { ...f, kind };
		else if (kind !== f.kind) {
			custom = false;
			setRule(setTimes({ ...blankForm(kind, f.start), title: f.title, note: f.note }, f.times));
		}
	}
	function choosePreset(p: Preset) {
		custom = p === 'custom';
		if (p !== 'custom') setRule(applyPreset(f, p));
		else if (!f.rec) setRule(applyPreset(f, 'week'));
	}
	function chooseFreq(freq: Rec['freq']) {
		custom = true;
		setRule(setFreq(f, freq));
	}
	function chooseEnd(type: End['type']) {
		const month = addDays(f.start, 30);
		tune({ end: type === 'until' ? { type, date: month < MAX_DATE ? month : MAX_DATE } : type === 'count' ? { type, count: 7 } : { type } });
	}
	function toggleDay(day: number) {
		const days = f.rec?.weekdays ?? [];
		const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b);
		// Хоч один день має лишитися.
		if (next.length) tune({ weekdays: next });
	}
	function chooseStart(start: string) {
		if (isDate(start)) f = { ...f, start, rec: setStart(ruled, start).rec };
	}
	const whole = (value: string, max: number) => (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max ? Number(value) : null);
	function chooseN(value: string) {
		const n = whole(value, 99);
		if (n) tune({ n });
	}
	function chooseCount(value: string) {
		const count = whole(value, 365);
		if (count) tune({ end: { type: 'count', count } });
	}
	function addNotice() {
		const free = notices.find((n) => !f.notify.includes(n));
		if (free !== undefined) f = { ...f, notify: [...f.notify, free] };
	}

	const submit: SubmitFunction = (input) => send(saved(event ? 'Зміни збережено.' : 'Додано.'), () => (asking = false))(input);
	const check: SubmitFunction = (input) => {
		tried = !parsed.ok;
		if (parsed.ok && !event?.repeats) return submit(input);
		asking = parsed.ok;
		input.cancel();
	};
	/** Після повернення з вибору «що змінити» форма показана згори, а помилка внизу. */
	const reveal = (node: HTMLElement) => node.scrollIntoView({ block: 'nearest' });
</script>

{#if asking && event && opened && parsed.ok}
	<HealthScope {event} edit={{ series, opened: JSON.stringify(opened) }} onlyThis={thisOnly(opened, event.ownTime, parsed.value)} {busy} {submit} {oncancel} />
{:else}
	<StepTitle>{event ? 'Змінити подію' : 'Нова подія'}</StepTitle>
	<form method="POST" action={event ? '?/healthEdit' : '?/healthCreate'} use:enhance={check}>
		<input type="hidden" name="series" value={series} />
		{#if event}
			<HealthKey of={event.key} />
			<input type="hidden" name="scope" value="all" />
			<input type="hidden" name="opened" value={JSON.stringify(opened)} />
		{/if}

		<label class="field">
			<span class="label">Назва</span>
			<input value={f.title} oninput={(e) => (f = { ...f, title: e.currentTarget.value })} maxlength="60" autocomplete="off" placeholder={f.kind === 'pill' ? 'Від кліщів' : 'Від сказу'} />
		</label>
		<Segments label="Таблетка чи вакцина" options={KINDS} value={f.kind} onchange={chooseKind} />
		<label class="field">
			<span class="label">Дата</span>
			<input type="date" value={f.start} oninput={(e) => chooseStart(e.currentTarget.value)} min={MIN_DATE} max={MAX_DATE} required />
		</label>

		<div class="field" role="group" aria-label="Час">
			<span class="label">Час (необов’язково)</span>
			{#each f.times as time, i}
				<div class="line">
					<input type="time" value={time} aria-label="Час {i + 1}" required oninput={(e) => { const v = e.currentTarget.value; if (isTime(v)) f = setTimes(f, f.times.with(i, v)); }} />
					<button type="button" class="remove" aria-label="Прибрати час {i + 1}" onclick={() => (f = setTimes(f, f.times.toSpliced(i, 1)))}>×</button>
				</div>
			{/each}
			{#if f.times.length < MAX_TIMES}
				<button type="button" class="link label" onclick={() => (f = setTimes(f, [...f.times, nextTime(f.times)]))}>{timed ? 'Додати ще час того ж дня' : 'Додати час'}</button>
			{/if}
		</div>

		<label class="field">
			<span class="label">Повторення</span>
			<select value={preset} onchange={(e) => choosePreset(e.currentTarget.value as Preset)}>
				{#each presetsFor(f.start) as p (p)}<option value={p}>{presetText(f, p)}</option>{/each}
				<option value="custom">Налаштувати…</option>
			</select>
		</label>

		{#if preset === 'custom' && f.rec}
			{@const { freq, n, weekdays, mode, end } = f.rec}
			<div class="fact custom">
				<div class="field" role="group" aria-label="Повторювати кожні">
					<span class="label">Повторювати кожні</span>
					<div class="line">
						<input type="number" inputmode="numeric" min="1" max="99" step="1" required aria-label="Інтервал" value={n} oninput={(e) => chooseN(e.currentTarget.value)} />
						<select aria-label="Одиниця" value={freq} onchange={(e) => chooseFreq(e.currentTarget.value as Rec['freq'])}>
							{#each FREQS as unit (unit)}<option value={unit}>{unitText(n, unit)}</option>{/each}
						</select>
					</div>
				</div>
				{#if freq === 'week'}
					<div class="field" role="group" aria-label="Повторювати в">
						<span class="label">Повторювати в</span>
						<div class="weekdays">
							{#each DAY_SHORT as day, i}
								<button type="button" class="label" aria-label={DAY_FULL[i]} aria-pressed={weekdays.includes(i)} onclick={() => toggleDay(i)}>{day}</button>
							{/each}
						</div>
					</div>
				{:else if freq === 'month'}
					<label class="field">
						<span class="label">У який день</span>
						<select value={mode} onchange={(e) => tune({ mode: e.currentTarget.value as MonthMode })}>
							{#each modes as m (m)}<option value={m}>{monthModes(f.start).includes(m) ? modeText(f, m) : 'як у графіку'}</option>{/each}
						</select>
					</label>
				{/if}
				<div class="field" role="group" aria-label="Закінчення">
					<span class="label">Закінчення</span>
					<select aria-label="Закінчення" value={end.type} onchange={(e) => chooseEnd(e.currentTarget.value as End['type'])}>
						<option value="never">ніколи</option>
						<option value="until">у певний день</option>
						<option value="count">після кількох разів</option>
					</select>
					{#if end.type === 'until'}
						<input type="date" aria-label="Останній день" min={MIN_DATE} max={MAX_DATE} required value={end.date} oninput={(e) => { const date = e.currentTarget.value; if (isDate(date)) tune({ end: { type: 'until', date } }); }} />
					{:else if end.type === 'count'}
						<div class="line">
							<input type="number" inputmode="numeric" min="1" max="365" step="1" required aria-label="Скільки разів" value={end.count} oninput={(e) => chooseCount(e.currentTarget.value)} />
							<span class="unit">{unitText(end.count, f.times.length > 1 ? 'day' : 'time')}</span>
						</div>
					{/if}
				</div>
			</div>
		{/if}

		<div class="field" role="group" aria-label="Сповіщення у Slack">
			<span class="label">Сповіщення у Slack</span>
			{#each f.notify as notice, i}
				<div class="line">
					<select aria-label="Сповіщення {i + 1}" value={notice} onchange={(e) => (f = { ...f, notify: f.notify.with(i, Number(e.currentTarget.value)) })}>
						{#each notices as option (option)}<option value={option}>{notifyText(option, timed)}</option>{/each}
					</select>
					<button type="button" class="remove" aria-label="Прибрати сповіщення {i + 1}" onclick={() => (f = { ...f, notify: f.notify.toSpliced(i, 1) })}>×</button>
				</div>
			{/each}
			{#if notices.some((x) => !f.notify.includes(x))}
				<button type="button" class="link label" onclick={addNotice}>Додати сповіщення</button>
			{/if}
		</div>

		<label class="field">
			<span class="label">Опис</span>
			<input value={f.note} oninput={(e) => (f = { ...f, note: e.currentTarget.value })} maxlength="300" autocomplete="off" placeholder="Доза, з їжею чи без" />
		</label>

		<div class="fact">
			<div class="caption muted">Найближчі дати</div>
			<div class="body-strong">{preview.map((d) => fmtDate(d, today)).join(', ') || 'немає'}</div>
		</div>

		{#if problem}<p class="body danger" role="alert" {@attach reveal}>{problem}</p>{/if}
		<button class="btn btn-primary action" disabled={busy}>Зберегти</button>
	</form>
	<button type="button" class="link" onclick={oncancel}>Скасувати</button>
{/if}

<style>
	form { display: flex; flex-direction: column; gap: var(--space-4); }
	.field { min-width: 0; }
	.field input, select { width: 100%; min-width: 0; }
	select { font: inherit; color: inherit; min-height: var(--tap-min); padding: 0 var(--space-3); border-radius: var(--radius-sm); border: 2px solid var(--control-border); background: var(--surface); }
	.line { display: flex; gap: var(--space-2); align-items: center; }
	.line input, .line select, .line .unit { flex: 1; }
	.remove { width: var(--tap-min); height: var(--tap-min); flex: none; border: 0; border-radius: 50%; padding: 0; background: none; font-size: 24px; cursor: pointer; }
	.remove:active { background: var(--line); }
	.fact { background: var(--ground); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); }
	.custom { display: grid; gap: var(--space-3); }
	.custom input { background: var(--surface); }
	.weekdays { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-1); }
	.weekdays button { min-width: 0; min-height: var(--tap-min); padding: 0; border-radius: var(--radius-pill); border: 2px solid var(--control-border); background: var(--surface); cursor: pointer; }
	.weekdays button[aria-pressed='true'] { background: var(--cone); color: var(--on-cone); border-color: var(--cone); }
</style>
