// Запобіжник від квадратичних алгоритмів. Межі з великим запасом: у нормі це десятки мілісекунд.
import { expect, test } from 'vitest';
import { addDays } from '../walks/time';
import { editSeries, openedForm } from './edit';
import { occurrences, seriesDates } from './recurrence';
import { at, dose, rec, series } from './testkit';

test('moving a long series with all its records is fast', () => {
	const s = series({ start: '2020-12-30', times: ['08:00', '12:00', '16:00', '20:00'], rec: rec({ freq: 'day' }) });
	s.doses = seriesDates(s, '2026-12-29').flatMap((d) => [0, 1, 2, 3].map((keyIdx) => dose(d, { keyIdx })));
	const o = occurrences([s], '2026-12-30', '2026-12-30')[0];
	const started = performance.now();
	const change = editSeries(s, o, { ...openedForm(s, o), start: addDays(o.date, 1) }, 'all', at('2026-12-30T09:00'));
	expect(performance.now() - started).toBeLessThan(3000);
	expect(change.update!.doses).toHaveLength(s.doses.length);
}, 120_000);

test('cached days of a rule cannot be changed by a caller', () => {
	const rule = { start: '2026-12-01', rec: rec({ freq: 'day' }) };
	seriesDates(rule, '2026-12-03').push('2099-01-01');
	expect(seriesDates(rule, '2026-12-05')).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
	expect(seriesDates(rule, '2026-12-02')).toEqual(['2026-12-01', '2026-12-02']);
});
