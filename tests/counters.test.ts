import { describe, expect, it } from 'vitest';
import {
  counterInsights,
  countersMissing,
  daysBetween,
  dayLevel,
  entryMap,
  insightFacts,
  limitProgress,
  missingDays,
  monthEnd,
  monthTotals,
  periodRange,
  projection,
  rangeStats,
  rangeTotal,
  streak,
  tapEntry,
  valueEntry,
  yearTotal,
} from '../src/lib/counters';
import { addDays } from '../src/lib/dates';
import type { Counter, CounterEntry } from '../src/lib/types';

function counter(extra: Partial<Counter> = {}): Counter {
  return {
    id: 'c',
    name: 'Drink',
    unit: 'szt.',
    color: '#A9480C',
    order: 0,
    limit: null,
    start: null,
    since: '2026-01-01',
    archived: false,
    createdAt: '',
    updatedAt: '',
    ...extra,
  };
}

function entry(date: string, value: number, counterId = 'c'): CounterEntry {
  return { id: `${counterId}|${date}`, counterId, date, value, taps: [], source: 'entry', updatedAt: '' };
}

/** One entry per day from `from`, values taken in turn from `pattern`. */
function days(from: string, count: number, pattern: number[]): CounterEntry[] {
  return Array.from({ length: count }, (_, i) => entry(addDays(from, i), pattern[i % pattern.length]));
}

describe('dates', () => {
  it('counts days across DST and finds period ranges with Monday weeks', () => {
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-01-01', '2026-12-31')).toBe(364);
    expect(monthEnd('2028-02-10')).toBe('2028-02-29');
    expect(periodRange('week', '2026-12-04')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(periodRange('month', '2026-12-04')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});

describe('totals and averages', () => {
  it('adds the start value to its year only, and averages over days from 1 January', () => {
    const c = counter({ start: { value: 100, date: '2026-11-30' }, since: '2026-12-01' });
    const map = entryMap([entry('2026-12-01', 2), entry('2026-12-02', 0), entry('2026-12-03', 1), entry('2026-12-03', 9, 'other')], 'c');
    expect(yearTotal(c, map, 2026, '2026-12-04')).toBe(103);
    expect(yearTotal(c, map, 2027, '2027-01-05')).toBe(0);
    const s = rangeStats(c, map, '2026-01-01', '2026-12-31', '2026-12-04');
    expect(s.total).toBe(103);
    expect(s.startValue).toBe(100);
    // Up to yesterday (today has no entry yet): 337 days.
    expect(s.perDay).toBeCloseTo(103 / 337);
    // A month has no start value: averages over filled days.
    const m = rangeStats(c, map, '2026-12-01', '2026-12-31', '2026-12-04');
    expect(m.total).toBe(3);
    expect(m.perDay).toBe(1);
    expect(m.weekdays[1]).toBe(2); // Tuesday 1.12
  });

  it('adds up any range, with the start value only when all its days are covered', () => {
    const map = entryMap([entry('2026-01-01', 1), entry('2026-12-31', 2), entry('2027-01-01', 4)], 'c');
    const today = '2027-01-02';
    expect(rangeTotal(counter(), map, '2026-01-01', '2026-12-31', today)).toBe(3);
    expect(rangeTotal(counter(), map, '2026-12-31', '2027-12-31', today)).toBe(6);
    expect(rangeTotal(counter(), map, '2026-06-01', '2026-06-30', today)).toBe(0);

    const c = counter({ start: { value: 100, date: '2026-11-30' } });
    expect(rangeTotal(c, map, '2026-01-01', '2026-11-30', today)).toBe(101);
    expect(rangeTotal(c, map, '2026-01-01', '2026-11-29', today)).toBe(1);
    expect(rangeTotal(c, map, '2026-02-01', '2026-12-31', today)).toBe(2);
    expect(rangeStats(c, map, '2026-02-01', '2026-12-31', today).startValue).toBe(0);
  });

  it('sums months and gives levels for the calendar', () => {
    const map = entryMap([entry('2026-01-05', 3), entry('2026-01-06', 1), entry('2026-03-01', 2)], 'c');
    expect(monthTotals(map, 2026).slice(0, 3)).toEqual([4, 0, 2]);
    expect([undefined, entry('d', 0), entry('d', 1), entry('d', 2), entry('d', 7)].map(dayLevel)).toEqual([null, 0, 1, 2, 3]);
  });
});

describe('projection', () => {
  it('projects the year at the pace so far and at the pace of the last 30 days', () => {
    const c = counter();
    // 1.01-30.06 (181 days): 1 a day, then July 2 a day. Last day 31.07, 153 days left.
    const entries = [...days('2026-01-01', 181, [1]), ...days('2026-07-01', 31, [2])];
    const p = projection(c, entryMap(entries, 'c'), '2026-08-01');
    const total = 181 + 62;
    expect(p.year).toBe(Math.round(total + (total / 212) * 153));
    expect(p.recentPerDay).toBe(2);
    expect(p.recent).toBe(total + 2 * 153);
  });

  it('says nothing with fewer than 14 days', () => {
    const c = counter({ since: '2026-12-01' });
    const p = projection(c, entryMap(days('2026-12-01', 3, [1]), 'c'), '2026-12-04');
    expect(p).toEqual({ year: null, recent: null, recentPerDay: null });
  });
});

describe('limit and streaks', () => {
  it('counts the current week against a max limit', () => {
    const c = counter({ limit: { kind: 'max', amount: 6, period: 'week' } });
    const map = entryMap([entry('2026-11-29', 5), entry('2026-11-30', 2), entry('2026-12-03', 3)], 'c');
    expect(limitProgress(c, map, '2026-12-04')).toMatchObject({ used: 5, ok: true });
    expect(limitProgress(counter(), map, '2026-12-04')).toBeNull();
  });

  it('counts days with 0 in a row for a max limit; a missing day breaks it', () => {
    const c = counter({ since: '2026-11-20', limit: { kind: 'max', amount: 6, period: 'week' } });
    const entries = [...days('2026-11-20', 5, [0]), entry('2026-11-25', 1), ...days('2026-11-26', 3, [0]), ...days('2026-11-30', 4, [0])];
    const s = streak(c, entryMap(entries, 'c'), '2026-12-04');
    expect(s).toEqual({ kind: 'zero', current: 4, best: 5 });
    const min = streak({ ...c, limit: { kind: 'min', amount: 3, period: 'week' } }, entryMap(entries, 'c'), '2026-12-04');
    expect(min).toEqual({ kind: 'some', current: 0, best: 1 });
  });
});

describe('missing days', () => {
  it('lists days from since to yesterday without an entry and counters missing a day', () => {
    const c = counter({ since: '2026-11-30' });
    const map = entryMap([entry('2026-12-01', 0), entry('2026-12-03', 1)], 'c');
    expect(missingDays(c, map, '2026-12-04')).toEqual(['2026-12-02', '2026-11-30']);
    const late = counter({ id: 'late', since: '2026-12-04' });
    const archived = counter({ id: 'old', archived: true });
    const all = [c, late, archived];
    expect(countersMissing(all, [entry('2026-12-03', 1)], '2026-12-03')).toEqual([]);
    expect(countersMissing(all, [], '2026-12-03').map((x) => x.id)).toEqual(['c']);
  });
});

describe('entries', () => {
  it('adds taps with times and keeps them when a value is typed in', () => {
    const first = tapEntry('c', undefined, '2026-12-04', '20:14', 'now');
    const second = tapEntry('c', first, '2026-12-04', '21:30', 'now');
    expect(second).toMatchObject({ id: 'c|2026-12-04', value: 2, taps: ['20:14', '21:30'], source: 'tap' });
    expect(valueEntry('c', second, '2026-12-04', 1, 'now')).toMatchObject({ value: 1, taps: ['20:14'], source: 'entry' });
    expect(valueEntry('c', second, '2026-12-04', 2, 'now').source).toBe('tap');
  });
});

describe('insights', () => {
  it('finds the busiest weekdays and compares the last 30 days with the year', () => {
    const c = counter({ limit: { kind: 'max', amount: 6, period: 'week' } });
    // 2026-01-05 is a Monday: Mon-Thu 0, Fri 2, Sat 3, Sun 1 for 20 weeks, then 30 quiet days.
    const entries = [...days('2026-01-05', 140, [0, 0, 0, 0, 2, 3, 1]), ...days('2026-05-25', 30, [0])];
    const map = entryMap(entries, 'c');
    const lines = counterInsights(c, map, '2026-06-24');
    expect(lines[0]).toContain('Najwięcej w soboty');
    expect(lines[1]).toContain('mniej niż średnia roku');
    const facts = insightFacts(c, map, '2026-06-24');
    expect(facts).toMatchObject({ licznik: 'Drink', suma_roku: 120, seria_obecna_dni: 30 });
  });
});
