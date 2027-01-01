import { addDays, parseDateKey } from './dates';
import type { Counter, CounterDay, CounterEntry, CounterLimit } from './types';

/** Colours to pick from for a new counter. */
export const COUNTER_COLORS = ['#2F6FB0', '#8A5A2B', '#1E6B45', '#A9480C', '#7A3E8F', '#9C7A12'] as const;

/** Fewer days than this and a projection would be a guess. */
export const MIN_PROJECTION_DAYS = 14;
/** Window of the "recent pace" projection. */
export const RECENT_DAYS = 30;
const DAYS_PER_MONTH = 365.25 / 12;

export const MONTHS_SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
export const MONTHS = [
  'Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec',
  'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień',
];
/** Monday first. */
export const WEEKDAYS_MON = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];

export function entryId(counterId: string, date: string): string {
  return `${counterId}|${date}`;
}

/** Number of days from `a` to `b` (negative when b is earlier). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDateKey(b).getTime() - parseDateKey(a).getTime()) / 86_400_000);
}

/** Inclusive list of days, oldest first; empty when `to` is before `from`. */
export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

const maxKey = (a: string, b: string) => (a > b ? a : b);
const minKey = (a: string, b: string) => (a < b ? a : b);

/** 0 = Monday ... 6 = Sunday. */
export function weekdayMon(date: string): number {
  return (parseDateKey(date).getDay() + 6) % 7;
}

export function yearOf(date: string): number {
  return Number(date.slice(0, 4));
}

export function yearStart(year: number): string {
  return `${year}-01-01`;
}

export function yearEnd(year: number): string {
  return `${year}-12-31`;
}

export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

export function monthEnd(date: string): string {
  const d = parseDateKey(monthStart(date));
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return `${date.slice(0, 7)}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The period of a limit that contains `date`; weeks start on Monday. */
export function periodRange(period: CounterLimit['period'], date: string): { from: string; to: string } {
  if (period === 'day') return { from: date, to: date };
  if (period === 'week') {
    const from = addDays(date, -weekdayMon(date));
    return { from, to: addDays(from, 6) };
  }
  return { from: monthStart(date), to: monthEnd(date) };
}

/** A counter's entries by date. */
export type EntryMap = Map<string, CounterEntry>;

export function entryMap(entries: readonly CounterEntry[], counterId: string): EntryMap {
  const map: EntryMap = new Map();
  for (const e of entries) if (e.counterId === counterId) map.set(e.date, e);
  return map;
}

/** Sum of daily values between two days (inclusive). */
export function sumRange(map: EntryMap, from: string, to: string): number {
  let sum = 0;
  for (const [date, e] of map) if (date >= from && date <= to) sum += e.value;
  return sum;
}

/** Days with an entry between two days (inclusive). */
export function filledDays(map: EntryMap, from: string, to: string): number {
  let n = 0;
  for (const date of map.keys()) if (date >= from && date <= to) n++;
  return n;
}

/** Today when it already has an entry, otherwise yesterday: the last day that can be judged. */
export function lastCountedDay(map: EntryMap, today: string): string {
  return map.has(today) ? today : addDays(today, -1);
}

/** The start value, when it belongs to this year. */
export function startValueIn(counter: Counter, year: number): number {
  return counter.start && yearOf(counter.start.date) === year ? counter.start.value : 0;
}

/**
 * The start value, when a range covers all the days it stands for (1 January to its date).
 * It has no split into days, so a range with only some of them leaves it out.
 */
export function startValueFor(counter: Counter, from: string, to: string): number {
  const start = counter.start;
  return start && from <= yearStart(yearOf(start.date)) && to >= start.date ? start.value : 0;
}

/** Total of a range up to today, with the start value when the range covers it. */
export function rangeTotal(counter: Counter, map: EntryMap, from: string, to: string, today: string): number {
  return sumRange(map, from, minKey(to, today)) + startValueFor(counter, from, to);
}

/** Year total up to today, with the start value carried over from before tracking. */
export function yearTotal(counter: Counter, map: EntryMap, year: number, today: string): number {
  return sumRange(map, yearStart(year), minKey(yearEnd(year), today)) + startValueIn(counter, year);
}

/** Days from `since` to yesterday that have no entry yet, newest first. */
export function missingDays(counter: Counter, map: EntryMap, today: string, limit = Infinity): string[] {
  const out: string[] = [];
  for (let d = addDays(today, -1); d >= counter.since && out.length < limit; d = addDays(d, -1)) {
    if (!map.has(d)) out.push(d);
  }
  return out;
}

/** Active counters that still need a value for `date` (normally yesterday). */
export function countersMissing(counters: readonly Counter[], entries: readonly CounterEntry[], date: string): Counter[] {
  const filled = new Set(entries.filter((e) => e.date === date).map((e) => e.counterId));
  return counters.filter((c) => !c.archived && c.since <= date && !filled.has(c.id));
}

export interface LimitProgress {
  limit: CounterLimit;
  from: string;
  to: string;
  used: number;
  /** max: still within the limit; min: the minimum is reached. */
  ok: boolean;
}

export function limitProgress(counter: Counter, map: EntryMap, today: string): LimitProgress | null {
  const limit = counter.limit;
  if (!limit) return null;
  const { from, to } = periodRange(limit.period, today);
  const used = sumRange(map, from, minKey(to, today));
  return { limit, from, to, used, ok: limit.kind === 'max' ? used <= limit.amount : used >= limit.amount };
}

export interface Streak {
  /** max limit: days in a row with 0. min limit: days in a row with something. */
  kind: 'zero' | 'some';
  current: number;
  best: number;
}

/** Streaks for counters with a limit; a day without an entry breaks the streak. */
export function streak(counter: Counter, map: EntryMap, today: string): Streak | null {
  if (!counter.limit) return null;
  const kind = counter.limit.kind === 'max' ? 'zero' : 'some';
  const good = (d: string) => {
    const e = map.get(d);
    return e !== undefined && (kind === 'zero' ? e.value <= 0 : e.value > 0);
  };
  const last = lastCountedDay(map, today);
  let current = 0;
  for (let d = last; d >= counter.since && good(d); d = addDays(d, -1)) current++;
  let best = 0;
  let run = 0;
  for (const d of eachDay(counter.since, last)) {
    run = good(d) ? run + 1 : 0;
    if (run > best) best = run;
  }
  return { kind, current, best };
}

export interface Projection {
  /** Year-end total at the pace of the year so far; null with too little data. */
  year: number | null;
  /** Year-end total at the pace of the last 30 days; null with too little data. */
  recent: number | null;
  recentPerDay: number | null;
}

/** Year-end projections for the current year. */
export function projection(counter: Counter, map: EntryMap, today: string): Projection {
  const year = yearOf(today);
  const last = lastCountedDay(map, today);
  const total = yearTotal(counter, map, year, last);
  const remaining = Math.max(0, daysBetween(last, yearEnd(year)));
  const paceFrom = startValueIn(counter, year) > 0 ? yearStart(year) : maxKey(yearStart(year), counter.since);
  const elapsed = daysBetween(paceFrom, last) + 1;
  const yearPace = elapsed >= MIN_PROJECTION_DAYS ? total + (total / elapsed) * remaining : null;
  const recentFrom = maxKey(addDays(last, -(RECENT_DAYS - 1)), counter.since);
  const recentFilled = filledDays(map, recentFrom, last);
  const recentPerDay = recentFilled >= MIN_PROJECTION_DAYS ? sumRange(map, recentFrom, last) / recentFilled : null;
  return {
    year: yearPace === null ? null : Math.round(yearPace),
    recent: recentPerDay === null ? null : Math.round(total + recentPerDay * remaining),
    recentPerDay,
  };
}

export interface RangeStats {
  from: string;
  to: string;
  total: number;
  /** Part of the total that is the start value (no split into days). */
  startValue: number;
  filled: number;
  perDay: number | null;
  perWeek: number | null;
  perMonth: number | null;
  /** Average per weekday, Monday first; null where no day was filled. */
  weekdays: (number | null)[];
}

/**
 * Totals and averages for a range. With a start value in it, the average spreads the whole
 * total over all days of the range, since the start value has no days.
 */
export function rangeStats(counter: Counter, map: EntryMap, from: string, to: string, today: string): RangeStats {
  const last = minKey(to, lastCountedDay(map, today));
  const startValue = startValueFor(counter, from, to);
  const daily = sumRange(map, from, last);
  const filled = filledDays(map, from, last);
  const total = daily + startValue;
  let perDay: number | null = null;
  if (startValue > 0) perDay = total / Math.max(1, daysBetween(from, last) + 1);
  else if (filled > 0) perDay = daily / filled;
  const sums = [0, 0, 0, 0, 0, 0, 0];
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const [date, e] of map) {
    if (date < from || date > last) continue;
    const w = weekdayMon(date);
    sums[w] += e.value;
    counts[w]++;
  }
  return {
    from,
    to,
    total,
    startValue,
    filled,
    perDay,
    perWeek: perDay === null ? null : perDay * 7,
    perMonth: perDay === null ? null : perDay * DAYS_PER_MONTH,
    weekdays: sums.map((s, i) => (counts[i] ? s / counts[i] : null)),
  };
}

/** Sum of daily values per month of a year (the start value is not split into months). */
export function monthTotals(map: EntryMap, year: number): number[] {
  const out = new Array<number>(12).fill(0);
  for (const [date, e] of map) if (yearOf(date) === year) out[Number(date.slice(5, 7)) - 1] += e.value;
  return out;
}

/** Years with any data, newest first. */
export function dataYears(counter: Counter, map: EntryMap): number[] {
  const years = new Set<number>();
  for (const date of map.keys()) years.add(yearOf(date));
  if (counter.start) years.add(yearOf(counter.start.date));
  return [...years].sort((a, b) => b - a);
}

/** Calendar level of a day: null = not filled in, then 0, 1, 2, 3 (3 or more). */
export function dayLevel(e: CounterEntry | undefined): 0 | 1 | 2 | 3 | null {
  if (!e) return null;
  if (e.value <= 0) return 0;
  return e.value >= 3 ? 3 : (Math.round(e.value) as 1 | 2);
}

/** One more +1 for today, with its time. */
export function tapEntry(counterId: string, existing: CounterEntry | undefined, date: string, time: string, now = new Date().toISOString()): CounterEntry {
  return {
    id: entryId(counterId, date),
    counterId,
    date,
    value: (existing?.value ?? 0) + 1,
    taps: [...(existing?.taps ?? []), time],
    source: existing?.source ?? 'tap',
    updatedAt: now,
  };
}

/** A value typed in for a day; keeps earlier tap times while they still fit the value. */
export function valueEntry(counterId: string, existing: CounterEntry | undefined, date: string, value: number, now = new Date().toISOString()): CounterEntry {
  const taps = existing?.taps ?? [];
  return {
    id: entryId(counterId, date),
    counterId,
    date,
    value,
    taps: taps.slice(0, Math.max(0, Math.floor(value))),
    source: existing && existing.value === value ? existing.source : 'entry',
    updatedAt: now,
  };
}

export function dayNote(days: readonly CounterDay[], date: string): string {
  return days.find((d) => d.date === date)?.note ?? '';
}

/** "1 234" or "1,5" */
export function formatCount(n: number, decimals = 0): string {
  const factor = 10 ** decimals;
  const rounded = Math.round(n * factor) / factor;
  return rounded.toLocaleString('pl-PL', { maximumFractionDigits: decimals, useGrouping: true }).replace(/ /g, ' ');
}

/** Averages need a decimal when they are small. */
export function formatAverage(n: number | null): string {
  if (n === null) return '-';
  return formatCount(n, Math.abs(n) < 10 ? 1 : 0);
}

/** Facts worth saying in words, computed from the numbers (no AI). */
export function counterInsights(counter: Counter, map: EntryMap, today: string): string[] {
  const year = yearOf(today);
  const out: string[] = [];
  const stats = rangeStats(counter, map, yearStart(year), yearEnd(year), today);
  const days = stats.weekdays.map((v, i) => ({ v, i })).filter((x): x is { v: number; i: number } => x.v !== null);
  if (stats.filled >= MIN_PROJECTION_DAYS && days.length === 7) {
    const top = days.reduce((a, b) => (b.v > a.v ? b : a));
    const low = days.reduce((a, b) => (b.v < a.v ? b : a));
    if (top.v > 0 && top.v >= low.v * 1.5) {
      out.push(`Najwięcej w ${WEEKDAY_LOCATIVE[top.i]}: średnio ${formatAverage(top.v)} dziennie, najmniej w ${WEEKDAY_LOCATIVE[low.i]} (${formatAverage(low.v)}).`);
    }
  }
  const p = projection(counter, map, today);
  const daily = rangeStats(counter, map, maxKey(yearStart(year), counter.since), yearEnd(year), today).perDay;
  if (p.recentPerDay !== null && daily !== null && daily > 0) {
    const change = (p.recentPerDay - daily) / daily;
    if (Math.abs(change) >= 0.15) {
      out.push(
        `Ostatnie 30 dni: ${formatAverage(p.recentPerDay)} dziennie, o ${Math.round(Math.abs(change) * 100)}% ${change > 0 ? 'więcej' : 'mniej'} niż średnia roku.`,
      );
    } else {
      out.push(`Ostatnie 30 dni w tempie podobnym do średniej roku (${formatAverage(p.recentPerDay)} dziennie).`);
    }
  }
  const months = monthTotals(map, year).slice(0, Number(today.slice(5, 7)));
  if (months.length >= 3) {
    const top = months.reduce((best, v, i) => (v > months[best] ? i : best), 0);
    if (months[top] > 0) out.push(`Najwięcej w miesiącu: ${MONTHS[top].toLowerCase()} (${formatCount(months[top])} ${counter.unit}).`);
  }
  return out;
}

const WEEKDAY_LOCATIVE = ['poniedziałki', 'wtorki', 'środy', 'czwartki', 'piątki', 'soboty', 'niedziele'];

/** Numbers handed to the AI summary; the AI only puts them into words. */
export function insightFacts(counter: Counter, map: EntryMap, today: string) {
  const year = yearOf(today);
  const stats = rangeStats(counter, map, yearStart(year), yearEnd(year), today);
  const p = projection(counter, map, today);
  const limit = limitProgress(counter, map, today);
  const s = streak(counter, map, today);
  const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);
  const lastYear = sumRange(map, yearStart(year - 1), yearEnd(year - 1)) + startValueIn(counter, year - 1);
  return {
    licznik: counter.name,
    jednostka: counter.unit,
    dzis: today,
    rok: year,
    suma_roku: stats.total,
    srednio_dziennie: round1(stats.perDay),
    srednio_tygodniowo: round1(stats.perWeek),
    srednio_wg_dnia_tygodnia: Object.fromEntries(WEEKDAYS_MON.map((d, i) => [d, round1(stats.weekdays[i])])),
    miesiace: Object.fromEntries(monthTotals(map, year).slice(0, Number(today.slice(5, 7))).map((v, i) => [MONTHS_SHORT[i], v])),
    ostatnie_30_dni_dziennie: round1(p.recentPerDay),
    prognoza_na_koniec_roku_tempo_roku: p.year,
    prognoza_na_koniec_roku_tempo_30_dni: p.recent,
    ...(lastYear > 0 ? { poprzedni_rok_suma: lastYear } : {}),
    ...(limit
      ? {
          limit: `${limit.limit.kind === 'max' ? 'maksymalnie' : 'co najmniej'} ${limit.limit.amount} na ${PERIOD_LABEL[limit.limit.period]}`,
          limit_wykorzystane_w_biezacym_okresie: limit.used,
        }
      : {}),
    ...(s ? { seria_obecna_dni: s.current, seria_rekord_dni: s.best, seria_rodzaj: s.kind === 'zero' ? 'dni bez' : 'dni z' } : {}),
  };
}

export const PERIOD_LABEL: Record<CounterLimit['period'], string> = { day: 'dzień', week: 'tydzień', month: 'miesiąc' };
