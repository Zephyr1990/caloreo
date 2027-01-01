import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { parseNumber } from '../components/NumberField';
import { TabBar } from '../components/TabBar';
import {
  COUNTER_COLORS,
  MONTHS,
  PERIOD_LABEL,
  WEEKDAYS_MON,
  counterInsights,
  countersMissing,
  dataYears,
  dayLevel,
  dayNote,
  entryId,
  entryMap,
  formatAverage,
  formatCount,
  insightFacts,
  limitProgress,
  missingDays,
  monthEnd,
  monthStart,
  monthTotals,
  projection,
  rangeStats,
  rangeTotal,
  startValueFor,
  streak,
  sumRange,
  tapEntry,
  valueEntry,
  weekdayMon,
  yearEnd,
  yearOf,
  yearStart,
  type EntryMap,
} from '../lib/counters';
import { addDays, isDateKey, longDate, rangeText, shortDate, timeOf, todayKey, weekdayShort } from '../lib/dates';
import {
  allCounterData,
  countersVersion,
  deleteCounter,
  deleteCounterDay,
  deleteCounterEntries,
  saveCounterData,
  type CounterData,
} from '../lib/db';
import { newId } from '../lib/id';
import { hrefs, navigate, type Route } from '../lib/router';
import { settings, updateSettings } from '../lib/settings';
import type { Counter, CounterEntry, CounterLimit } from '../lib/types';

type CounterRoute = Extract<Route, { name: 'counters' | 'counter' | 'counterHistory' | 'counterEdit' | 'counterEntry' }>;

export function CountersRoute({ route }: { route: CounterRoute }) {
  const data = useCounterData();
  if (!data) return <main class="screen" aria-busy="true" />;
  switch (route.name) {
    case 'counters':
      return <CountersList data={data} />;
    case 'counterEntry':
      return <DayEntry data={data} date={route.date} />;
    case 'counterEdit':
      return <CounterForm data={data} id={route.id} />;
    default: {
      const counter = data.counters.find((c) => c.id === route.id);
      if (!counter) return <NotFound />;
      return route.name === 'counter' ? <CounterDetail data={data} counter={counter} /> : <CounterHistory data={data} counter={counter} />;
    }
  }
}

function useCounterData(): CounterData | null {
  const version = countersVersion.value;
  const [data, setData] = useState<CounterData | null>(null);
  useEffect(() => {
    let alive = true;
    allCounterData().then((d) => alive && setData(d));
    return () => {
      alive = false;
    };
  }, [version]);
  return data;
}

function goBack(fallback: string) {
  if (history.length > 1) history.back();
  else navigate(fallback);
}

function TopBar({ title, back, action }: { title: string; back: string; action?: preact.ComponentChildren }) {
  return (
    <header class="topbar">
      <button type="button" class="round-btn" aria-label="Wróć" onClick={() => goBack(back)}>
        <Icon name="chevronLeft" />
      </button>
      <h1>{title}</h1>
      {action ?? <span class="spacer-44" />}
    </header>
  );
}

function NotFound() {
  return (
    <main class="screen">
      <TopBar title="Licznik" back={hrefs.counters()} />
      <div class="empty">Nie ma takiego licznika.</div>
    </main>
  );
}

const unitText = (c: Counter) => c.unit || 'szt.';

/* ---------- List ---------- */

type ListRange = 'year' | 'month' | 'today';
/** 'year' shows the days chosen in settings, when there are any. */
const listRange = signal<ListRange>('year');

interface LastTap {
  counter: Counter;
  before: CounterEntry | undefined;
  after: CounterEntry;
}

function CountersList({ data }: { data: CounterData }) {
  const today = todayKey();
  const yesterday = addDays(today, -1);
  const year = yearOf(today);
  const range = listRange.value;
  const chosen = settings.value.countersRange;
  const showChosen = chosen !== null && range === 'year';
  const active = data.counters.filter((c) => !c.archived);
  const archived = data.counters.filter((c) => c.archived);
  const missing = countersMissing(active, data.entries, yesterday);
  const [lastTap, setLastTap] = useState<LastTap | null>(null);

  const tap = async (counter: Counter, map: EntryMap) => {
    const now = new Date();
    const date = todayKey(now);
    const before = map.get(date);
    const after = tapEntry(counter.id, before, date, timeOf(now));
    await saveCounterData({ entries: [after] });
    setLastTap({ counter, before, after });
  };
  const undo = async () => {
    if (!lastTap) return;
    if (lastTap.before) await saveCounterData({ entries: [lastTap.before] });
    else await deleteCounterEntries([lastTap.after.id]);
    setLastTap(null);
  };

  const value = (c: Counter, map: EntryMap) => {
    if (range === 'today') return map.get(today)?.value ?? 0;
    if (range === 'month') return sumRange(map, monthStart(today), today);
    const { from, to } = chosen ?? { from: yearStart(year), to: yearEnd(year) };
    return rangeTotal(c, map, from, to, today);
  };

  return (
    <>
      <main class="screen with-tabbar">
        <header class="row-between" style={{ minHeight: '44px' }}>
          <h1 class="page-title">Liczniki</h1>
          <a class="round-btn" href={hrefs.counterNew()} aria-label="Nowy licznik">
            <Icon name="plus" />
          </a>
        </header>

        {active.length > 0 && (
          <div class="segmented" role="group" aria-label="Zakres" style={{ alignSelf: 'flex-start' }}>
            {(
              [
                ['year', chosen ? 'Zakres' : `Rok ${year}`],
                ['month', MONTHS[Number(today.slice(5, 7)) - 1]],
                ['today', 'Dziś'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={range === id} onClick={() => (listRange.value = id)}>
                {label}
              </button>
            ))}
          </div>
        )}

        {active.length > 0 && showChosen && (
          <section class="card" style={{ gap: '4px' }} aria-label="Wybrany zakres">
            <span style={{ fontSize: '16px', fontWeight: 700 }}>{rangeText(chosen.from, chosen.to)}</span>
            {(today < chosen.from || today > chosen.to) && (
              <span class="small muted">Dziś jest poza tym zakresem: +1 zapisze się, ale nie zmieni tych sum.</span>
            )}
            <div class="row" style={{ gap: '20px' }}>
              <button type="button" class="btn btn-ghost btn-small" style={{ paddingLeft: 0 }} onClick={() => updateSettings({ countersRange: null })}>
                Wróć do roku {year}
              </button>
              <a class="btn btn-ghost btn-small" href={hrefs.settingsCounters()}>
                Zmień zakres
              </a>
            </div>
          </section>
        )}

        {missing.length > 0 && (
          <section class="card counter-remind" aria-label="Wpis za wczoraj">
            <div class="row-between" style={{ gap: '10px' }}>
              <span class="stack" style={{ gap: '2px' }}>
                <span style={{ fontSize: '16px', fontWeight: 700 }}>Wpis za wczoraj</span>
                <span class="small" style={{ color: 'var(--ink-secondary)' }}>
                  {longDate(yesterday)} · jeszcze nie uzupełniony
                </span>
              </span>
              <a class="btn btn-primary btn-small" href={hrefs.counterEntry(yesterday)}>
                Uzupełnij
              </a>
            </div>
          </section>
        )}

        {active.length === 0 ? (
          <section class="card" style={{ alignItems: 'flex-start' }}>
            <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.5 }}>
              Licz cokolwiek: kawy, drinki, treningi, minuty czytania. Rano wpiszesz, ile było wczoraj, a statystyki i prognoza na
              koniec roku policzą się same.
            </p>
            <a class="btn btn-primary" href={hrefs.counterNew()}>
              <Icon name="plus" size={20} />
              Dodaj licznik
            </a>
          </section>
        ) : (
          <section class="list-card" aria-label="Twoje liczniki">
            {active.map((c) => {
              const map = entryMap(data.entries, c.id);
              const p = projection(c, map, today);
              const limit = limitProgress(c, map, today);
              const todayValue = map.get(today)?.value ?? 0;
              const meta = [
                range !== 'today' && todayValue > 0 ? `dziś ${formatCount(todayValue, 1)}` : '',
                limit ? `${limitPeriodText(limit.limit.period)} ${formatCount(limit.used, 1)} z ${formatCount(limit.limit.amount, 1)}` : '',
                range === 'year' && !showChosen && p.year !== null ? `koniec roku: ok. ${formatCount(p.year)}` : '',
              ].filter(Boolean);
              return (
                <div key={c.id} class="counter-row">
                  <a class="counter-link" href={hrefs.counter(c.id)}>
                    <span class="counter-dot" style={{ background: c.color }} aria-hidden="true" />
                    <span class="stack" style={{ gap: '2px', minWidth: 0, flex: 1 }}>
                      <span class="counter-name">{c.name}</span>
                      {meta.length > 0 && (
                        <span class="small" style={{ color: limit && !limit.ok ? 'var(--warn)' : 'var(--ink-secondary)' }}>
                          {meta.join(' · ')}
                        </span>
                      )}
                    </span>
                    <span class="counter-value">{formatCount(value(c, map), 1)}</span>
                  </a>
                  <button type="button" class="counter-plus" aria-label={`+1: ${c.name}`} onClick={() => void tap(c, map)}>
                    +1
                  </button>
                </div>
              );
            })}
          </section>
        )}

        {lastTap && (
          <div role="status" class="row-between counter-toast">
            <span>
              {lastTap.counter.name}: dziś {formatCount(lastTap.after.value, 1)}
            </span>
            <button type="button" class="btn btn-ghost btn-small" onClick={undo}>
              Cofnij
            </button>
          </div>
        )}

        {active.length > 0 && (
          <div class="small muted" style={{ padding: '0 4px' }}>
            {!showChosen && active.some((c) => c.start) ? 'Sumy roku zawierają stany na start. ' : ''}
            +1 dodaje do dziś. {showChosen ? '' : 'Prognoza: tempo całego roku. '}
            <a href={hrefs.counterEntry(yesterday)}>Wpis za inny dzień</a>
            {!chosen && (
              <>
                {' · '}
                <a href={hrefs.settingsCounters()}>Inny zakres dat</a>
              </>
            )}
          </div>
        )}

        {archived.length > 0 && (
          <section class="stack" aria-label="Zarchiwizowane">
            <h2 class="section-label">Zarchiwizowane</h2>
            <div class="list-card">
              {archived.map((c) => (
                <a key={c.id} class="counter-link counter-row" href={hrefs.counter(c.id)}>
                  <span class="counter-dot" style={{ background: c.color, opacity: 0.5 }} aria-hidden="true" />
                  <span class="counter-name" style={{ flex: 1 }}>
                    {c.name}
                  </span>
                  <Icon name="chevronRight" size={18} />
                </a>
              ))}
            </div>
          </section>
        )}
      </main>
      <div class="bottom">
        <TabBar active="counters" />
      </div>
    </>
  );
}

function limitPeriodText(period: CounterLimit['period']): string {
  return period === 'day' ? 'dziś' : period === 'week' ? 'ten tydzień' : 'ten miesiąc';
}

/* ---------- Entry for a day ---------- */

function DayEntry({ data, date: routeDate }: { data: CounterData; date: string | null }) {
  const today = todayKey();
  const yesterday = addDays(today, -1);
  // Without a day in the address: yesterday as of opening, so midnight does not swap the day being filled in.
  const [openedFor] = useState(yesterday);
  const date = routeDate && routeDate <= today ? routeDate : openedFor;
  const counters = data.counters.filter((c) => !c.archived && c.since <= date);
  const existing = (id: string) => data.entries.find((e) => e.id === entryId(id, date));
  const initial = () => Object.fromEntries(counters.map((c) => [c.id, valueText(existing(c.id)?.value ?? 0)]));
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [note, setNote] = useState(() => dayNote(data.days, date));
  // A different day in the address starts from that day's saved values (before anything can be typed).
  useLayoutEffect(() => {
    setValues(initial());
    setNote(dayNote(data.days, date));
  }, [date]);

  const parsed = counters.map((c) => ({ c, v: parseNumber(values[c.id] ?? '0') }));
  const valid = parsed.every((x) => x.v !== null && x.v >= 0);
  const title = date === yesterday ? 'Wpis za wczoraj' : date === today ? 'Wpis za dziś' : `Wpis za ${shortDate(date)}`;
  const go = (d: string) => navigate(hrefs.counterEntry(d), { replace: true });

  const save = async () => {
    if (!valid) return;
    const now = new Date().toISOString();
    const entries = parsed.map(({ c, v }) => valueEntry(c.id, existing(c.id), date, v as number, now));
    const trimmed = note.trim();
    await saveCounterData({ entries, days: trimmed ? [{ date, note: trimmed, updatedAt: now }] : [] });
    if (!trimmed && dayNote(data.days, date)) await deleteCounterDay(date);
    goBack(hrefs.counters());
  };

  const step = (id: string, delta: number) => {
    const v = parseNumber(values[id] ?? '0') ?? 0;
    setValues({ ...values, [id]: valueText(Math.max(0, v + delta)) });
  };

  return (
    <main class="screen">
      <TopBar title={title} back={hrefs.counters()} />
      <div class="row-between">
        <button type="button" class="round-btn" aria-label="Poprzedni dzień" onClick={() => go(addDays(date, -1))}>
          <Icon name="chevronLeft" />
        </button>
        <span style={{ fontSize: '17px', fontWeight: 700 }}>{longDate(date)}</span>
        <button type="button" class="round-btn" aria-label="Następny dzień" disabled={date >= today} onClick={() => go(addDays(date, 1))}>
          <Icon name="chevronRight" />
        </button>
      </div>
      <p class="small" style={{ margin: 0, padding: '0 4px', color: 'var(--ink-secondary)' }}>
        Ile było {date === yesterday ? 'wczoraj' : 'tego dnia'}? Zero też się liczy: dzień będzie oznaczony jako uzupełniony.
      </p>
      {counters.length === 0 ? (
        <div class="empty">Żaden licznik nie był jeszcze liczony tego dnia.</div>
      ) : (
        <section class="list-card" aria-label="Wartości">
          {counters.map((c) => {
            const v = parseNumber(values[c.id] ?? '0');
            return (
              <div key={c.id} class="counter-row" style={{ paddingRight: '8px' }}>
                <span class="counter-dot" style={{ background: c.color }} aria-hidden="true" />
                <label class="counter-name" for={`v-${c.id}`} style={{ flex: 1 }}>
                  {c.name}
                  {existing(c.id) ? '' : <span class="small muted"> · brak wpisu</span>}
                </label>
                <div class="stepper" role="group" aria-label={c.name}>
                  <button type="button" aria-label={`Mniej: ${c.name}`} disabled={v === null || v <= 0} onClick={() => step(c.id, -1)}>
                    −
                  </button>
                  <input
                    id={`v-${c.id}`}
                    class="stepper-input"
                    type="text"
                    inputMode="decimal"
                    value={values[c.id]}
                    aria-invalid={v === null || v < 0}
                    onFocus={(e) => e.currentTarget.select()}
                    onInput={(e) => setValues({ ...values, [c.id]: e.currentTarget.value })}
                  />
                  <button type="button" aria-label={`Więcej: ${c.name}`} onClick={() => step(c.id, 1)}>
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}
      <label class="field">
        <span class="label">Notatka (opcjonalnie)</span>
        <input class="input" type="text" value={note} placeholder="np. urodziny, wyjazd" onInput={(e) => setNote(e.currentTarget.value)} />
      </label>
      <button type="button" class="btn btn-primary btn-block" disabled={!valid || counters.length === 0} onClick={save}>
        Zapisz wpis za {shortDate(date)}
      </button>
      <div class="small muted" style={{ textAlign: 'center' }}>
        Możesz go poprawić później w historii licznika.
      </div>
    </main>
  );
}

function valueText(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

/* ---------- Detail and statistics ---------- */

const yearRange = (y: number) => ({ from: yearStart(y), to: yearEnd(y) });
const minKey = (a: string, b: string) => (a < b ? a : b);

type DetailRange = { kind: 'year'; year: number } | { kind: 'month' } | { kind: 'chosen' };

function CounterDetail({ data, counter }: { data: CounterData; counter: Counter }) {
  const today = todayKey();
  const year = yearOf(today);
  const map = entryMap(data.entries, counter.id);
  const chosen = settings.value.countersRange;
  const [range, setRange] = useState<DetailRange>(chosen && listRange.value === 'year' ? { kind: 'chosen' } : { kind: 'year', year });
  const years = [year, ...dataYears(counter, map).filter((y) => y < year)].slice(0, chosen ? 2 : 3);
  const monthIndex = Number(today.slice(5, 7)) - 1;
  const isCurrentYear = range.kind === 'year' && range.year === year;
  const { from, to } =
    range.kind === 'month'
      ? { from: monthStart(today), to: monthEnd(today) }
      : range.kind === 'chosen' && chosen
        ? chosen
        : yearRange(range.kind === 'year' ? range.year : year);
  // Months are charted for ranges within one year.
  const monthsYear = range.kind !== 'month' && yearOf(from) === yearOf(to) ? yearOf(from) : null;
  const inRange: EntryMap = new Map([...map].filter(([d]) => d >= from && d <= to));
  const monthOutside = (i: number) => {
    const first = `${monthsYear}-${String(i + 1).padStart(2, '0')}-01`;
    return first > minKey(to, today) || monthEnd(first) < from;
  };
  const startLeftOut =
    counter.start !== null && from <= counter.start.date && to >= yearStart(yearOf(counter.start.date)) && startValueFor(counter, from, to) === 0;
  const stats = rangeStats(counter, map, from, to, today);
  const p = projection(counter, map, today);
  const limit = limitProgress(counter, map, today);
  const s = streak(counter, map, today);
  const unit = unitText(counter);
  const heading =
    range.kind === 'month'
      ? `W ${MONTH_LOCATIVE[monthIndex]}, do ${Number(today.slice(8))}.`
      : range.kind === 'chosen'
        ? rangeText(from, to)
        : isCurrentYear
          ? `W ${year}, do ${longDate(today).split(', ')[1]}`
          : `W ${range.year}`;

  return (
    <main class="screen">
      <TopBar
        title={counter.name}
        back={hrefs.counters()}
        action={
          <a class="btn btn-ghost btn-small" href={hrefs.counterEdit(counter.id)}>
            Edytuj
          </a>
        }
      />
      <div class="segmented" role="group" aria-label="Zakres" style={{ alignSelf: 'flex-start' }}>
        {chosen && (
          <button type="button" aria-pressed={range.kind === 'chosen'} onClick={() => setRange({ kind: 'chosen' })}>
            Zakres
          </button>
        )}
        <button type="button" aria-pressed={isCurrentYear} onClick={() => setRange({ kind: 'year', year })}>
          {year}
        </button>
        <button type="button" aria-pressed={range.kind === 'month'} onClick={() => setRange({ kind: 'month' })}>
          {MONTHS[monthIndex]}
        </button>
        {years.slice(1).map((y) => (
          <button key={y} type="button" aria-pressed={range.kind === 'year' && range.year === y} onClick={() => setRange({ kind: 'year', year: y })}>
            {y}
          </button>
        ))}
      </div>

      <section class="card" style={{ gap: '6px' }}>
        <div class="label">{heading}</div>
        <div class="row" style={{ alignItems: 'baseline', gap: '8px' }}>
          <span class="hero-value" style={{ color: counter.color }}>
            {formatCount(stats.total, 1)}
          </span>
          <span class="hero-unit">{unit}</span>
        </div>
        {isCurrentYear && (
          <div class="grid-2">
            <ProjectionTile label="Koniec roku, tempo roku" value={p.year} />
            <ProjectionTile label="Koniec roku, tempo 30 dni" value={p.recent} />
          </div>
        )}
        {stats.startValue > 0 && counter.start && (
          <div class="small muted">
            W tym stan na start: {formatCount(stats.startValue, 1)} (do {shortDate(counter.start.date)}).
          </div>
        )}
        {startLeftOut && (
          <div class="small muted">Bez stanu na start: nie ma podziału na dni, więc liczy się tylko w zakresie od 1 stycznia do jego daty.</div>
        )}
      </section>

      {(limit || s) && !counter.archived && (
        <section class="card" style={{ gap: '10px' }}>
          {limit && (
            <div class="stack" style={{ gap: '6px' }}>
              <div class="row-between">
                <span style={{ fontWeight: 600 }}>
                  Limit: {limit.limit.kind === 'max' ? '' : 'co najmniej '}
                  {formatCount(limit.limit.amount, 1)} na {PERIOD_LABEL[limit.limit.period]}
                </span>
                <span class={limit.ok ? 'status-good' : 'status-over'}>
                  {formatCount(limit.used, 1)} z {formatCount(limit.limit.amount, 1)}
                </span>
              </div>
              <div
                class={`meter${limit.limit.kind === 'max' && !limit.ok ? ' over' : ''}`}
                role="progressbar"
                aria-label="Wykorzystanie limitu"
                aria-valuemin={0}
                aria-valuemax={limit.limit.amount}
                aria-valuenow={limit.used}
              >
                <div class="meter-fill" style={{ width: `${Math.min(100, (limit.used / Math.max(1, limit.limit.amount)) * 100)}%` }} />
              </div>
            </div>
          )}
          {s && (
            <div class="row-between">
              <span>
                {s.kind === 'zero' ? `Bez: ${counter.name.toLowerCase()}` : 'Z rzędu'}:{' '}
                <strong>
                  {s.current} {s.current === 1 ? 'dzień' : 'dni'} z rzędu
                </strong>
              </span>
              <span class="small muted">rekord {s.best}</span>
            </div>
          )}
        </section>
      )}

      <section class="card" style={{ gap: '10px' }}>
        <div class="label">Średnio</div>
        <div class="kpis">
          <Kpi label="na dzień" value={formatAverage(stats.perDay)} />
          <Kpi label="na tydzień" value={formatAverage(stats.perWeek)} />
          <Kpi label={range.kind === 'month' ? 'na miesiąc (tempo)' : 'na miesiąc'} value={formatAverage(stats.perMonth)} />
        </div>
        <div class="small muted">
          {stats.filled > 0 ? `Z ${stats.filled} uzupełnionych dni.` : 'Brak uzupełnionych dni w tym okresie.'}
          {stats.startValue > 0 ? ' Stan na start rozłożony na dni od początku okresu.' : ''}
        </div>
      </section>

      <section class="card" style={{ gap: '10px' }} aria-label="Średnio w dniu tygodnia">
        <div class="label">Średnio w dniu tygodnia</div>
        <Bars values={stats.weekdays} labels={WEEKDAYS_MON} color={counter.color} decimals />
      </section>

      {monthsYear !== null && (
        <section class="card" style={{ gap: '10px' }} aria-label={`Miesiące ${monthsYear}`}>
          <div class="label">Miesiące {monthsYear}</div>
          <Bars
            values={monthTotals(inRange, monthsYear).map((v, i) => (monthOutside(i) ? null : v))}
            labels={MONTHS.map((m) => m.charAt(0))}
            color={counter.color}
          />
        </section>
      )}

      {isCurrentYear && <Insights counter={counter} map={map} today={today} />}

      <a class="list-btn card" style={{ textDecoration: 'none', padding: '4px 14px', flexDirection: 'row' }} href={hrefs.counterHistory(counter.id)}>
        <Icon name="chart" size={20} />
        <span style={{ flex: 1 }}>Historia wpisów</span>
        {missingDays(counter, map, today, 99).length > 0 && (
          <span class="tag" style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}>
            brak: {missingDays(counter, map, today, 99).length >= 99 ? '99+' : missingDays(counter, map, today, 99).length}
          </span>
        )}
        <Icon name="chevronRight" size={18} />
      </a>
    </main>
  );
}

const MONTH_LOCATIVE = [
  'styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu',
  'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu',
];

function ProjectionTile({ label, value }: { label: string; value: number | null }) {
  return (
    <div class="kpi">
      <span class="kpi-label">{label}</span>
      <span class="kpi-value">{value === null ? 'za mało danych' : `ok. ${formatCount(value)}`}</span>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div class="kpi">
      <span class="kpi-value">{value}</span>
      <span class="kpi-unit">{label}</span>
    </div>
  );
}

function Bars({ values, labels, color, decimals }: { values: (number | null)[]; labels: string[]; color: string; decimals?: boolean }) {
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  return (
    <div class="bars" style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }}>
      {values.map((v, i) => (
        <div key={i} class="bars-col">
          <span class="bars-value">{v === null ? '' : decimals ? formatAverage(v) : formatCount(v)}</span>
          <span class="bars-track">
            <span class="bars-fill" style={{ height: `${max > 0 && v ? Math.max(4, (v / max) * 100) : 0}%`, background: color }} />
          </span>
          <span class="bars-label">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

function Insights({ counter, map, today }: { counter: Counter; map: EntryMap; today: string }) {
  const lines = counterInsights(counter, map, today);
  const [ai, setAi] = useState<{ kind: 'busy' | 'ok' | 'error'; text: string } | null>(null);
  const hasKey = settings.value.apiKey.trim() !== '';

  const describe = async () => {
    setAi({ kind: 'busy', text: 'Piszę…' });
    try {
      const { describeCounter } = await import('../lib/counterAi');
      const text = await describeCounter(insightFacts(counter, map, today), { apiKey: settings.value.apiKey, model: settings.value.model });
      setAi({ kind: 'ok', text });
    } catch (e) {
      setAi({ kind: 'error', text: e instanceof Error ? e.message : String(e) });
    }
  };

  if (lines.length === 0 && !hasKey) return null;
  return (
    <section class="card" style={{ gap: '10px' }} aria-label="Wnioski">
      <div class="label">Wnioski</div>
      {lines.length > 0 ? (
        <ul class="insights">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <div class="small muted">Wnioski pojawią się po kilku tygodniach wpisów.</div>
      )}
      {ai && (
        <p role="status" style={{ margin: 0, fontSize: '15px', lineHeight: 1.5, color: ai.kind === 'error' ? 'var(--warn)' : 'var(--ink)' }}>
          {ai.text}
        </p>
      )}
      {hasKey ? (
        <button type="button" class="btn btn-outline" disabled={ai?.kind === 'busy'} onClick={describe}>
          <Icon name="analyze" size={18} />
          {ai?.kind === 'ok' ? 'Opisz jeszcze raz (AI)' : 'Opisz słowami (AI)'}
        </button>
      ) : null}
      {hasKey && <div class="small muted">AI dostaje tylko policzone liczby tego licznika i ubiera je w słowa.</div>}
    </section>
  );
}

/* ---------- History: calendar and days ---------- */

function CounterHistory({ data, counter }: { data: CounterData; counter: Counter }) {
  const today = todayKey();
  const map = entryMap(data.entries, counter.id);
  const [month, setMonth] = useState(monthStart(today));
  const [editing, setEditing] = useState<string | null>(null);
  const first = monthStart(counter.start && counter.start.date < counter.since ? counter.start.date : counter.since);
  const end = monthEnd(month);
  const lead = weekdayMon(month);
  const days: string[] = [];
  for (let d = month; d <= end; d = addDays(d, 1)) days.push(d);
  const unit = unitText(counter);
  const listed = [...days].reverse().filter((d) => map.has(d) || (d < today && d >= counter.since));
  const shiftMonth = (delta: number) => {
    const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`);
    setEditing(null);
  };
  const monthIdx = Number(month.slice(5, 7)) - 1;

  return (
    <main class="screen">
      <TopBar title={`${counter.name}: historia`} back={hrefs.counter(counter.id)} />
      <section class="card" style={{ gap: '10px' }}>
        <div class="row-between">
          <button type="button" class="round-btn" aria-label="Poprzedni miesiąc" disabled={month <= first} onClick={() => shiftMonth(-1)}>
            <Icon name="chevronLeft" />
          </button>
          <span style={{ fontSize: '17px', fontWeight: 700 }}>
            {MONTHS[monthIdx]} {month.slice(0, 4)} · {formatCount(sumRange(map, month, end), 1)} {unit}
          </span>
          <button type="button" class="round-btn" aria-label="Następny miesiąc" disabled={month >= monthStart(today)} onClick={() => shiftMonth(1)}>
            <Icon name="chevronRight" />
          </button>
        </div>
        <div class="cal" role="grid" aria-label={`Kalendarz: ${MONTHS[monthIdx]}`}>
          {WEEKDAYS_MON.map((w) => (
            <span key={w} class="cal-head" aria-hidden="true">
              {w}
            </span>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`x${i}`} />
          ))}
          {days.map((d) => {
            const e = map.get(d);
            const level = dayLevel(e);
            const disabled = d > today || (d < counter.since && !e);
            return (
              <button
                key={d}
                type="button"
                class={`cal-day lvl-${disabled ? 'off' : level !== null ? level : d === today ? 'today' : 'none'}`}
                style={{ '--c': counter.color }}
                disabled={disabled}
                aria-pressed={editing === d}
                aria-label={`${shortDate(d)}: ${e ? `${formatCount(e.value, 1)} ${unit}` : d === today ? 'dziś, jeszcze bez wpisu' : 'brak wpisu'}`}
                onClick={() => setEditing(editing === d ? null : d)}
              >
                {Number(d.slice(8))}
              </button>
            );
          })}
        </div>
        <div class="cal-legend small muted" aria-hidden="true">
          <span>
            <i class="cal-key lvl-0" style={{ '--c': counter.color }} />0
          </span>
          <span>
            <i class="cal-key lvl-1" style={{ '--c': counter.color }} />1
          </span>
          <span>
            <i class="cal-key lvl-2" style={{ '--c': counter.color }} />2
          </span>
          <span>
            <i class="cal-key lvl-3" style={{ '--c': counter.color }} />
            3+
          </span>
          <span>
            <i class="cal-key lvl-none" />
            brak wpisu
          </span>
        </div>
      </section>

      {editing && <DayEditor key={editing} counter={counter} entry={map.get(editing)} date={editing} onDone={() => setEditing(null)} />}

      {listed.length === 0 ? (
        <div class="empty">Brak dni w tym miesiącu.</div>
      ) : (
        <section class="list-card" aria-label="Dni">
          {listed.map((d) => {
            const e = map.get(d);
            const note = dayNote(data.days, d);
            return (
              <button key={d} type="button" class="product-row" onClick={() => setEditing(d)}>
                <span class="stack" style={{ gap: '2px', minWidth: 0 }}>
                  <span style={{ fontWeight: 700 }}>
                    {weekdayShort(d)} {shortDate(d)}
                  </span>
                  {e && e.taps.length > 0 && (
                    <span class="small" style={{ color: 'var(--ink-secondary)' }}>
                      +1 o {e.taps.join(', ')}
                    </span>
                  )}
                  {note && <span class="small" style={{ color: 'var(--ink-secondary)' }}>{note}</span>}
                </span>
                {e ? (
                  <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {formatCount(e.value, 1)} {unit}
                  </span>
                ) : (
                  <span class="small" style={{ color: 'var(--warn)', whiteSpace: 'nowrap' }}>
                    brak wpisu · uzupełnij
                  </span>
                )}
              </button>
            );
          })}
        </section>
      )}
    </main>
  );
}

function DayEditor({ counter, entry, date, onDone }: { counter: Counter; entry: CounterEntry | undefined; date: string; onDone: () => void }) {
  const [text, setText] = useState(valueText(entry?.value ?? 0));
  const v = parseNumber(text);
  const valid = v !== null && v >= 0;
  const save = async () => {
    if (!valid) return;
    await saveCounterData({ entries: [valueEntry(counter.id, entry, date, v)] });
    onDone();
  };
  const remove = async () => {
    await deleteCounterEntries([entryId(counter.id, date)]);
    onDone();
  };
  return (
    <section class="card" style={{ gap: '10px' }} aria-label={`Wpis za ${shortDate(date)}`}>
      <div class="row-between">
        <label for="day-value" style={{ fontWeight: 700 }}>
          {longDate(date)}
        </label>
        <div class="stepper">
          <button type="button" aria-label="Mniej" disabled={!valid || v <= 0} onClick={() => setText(valueText(Math.max(0, (v ?? 0) - 1)))}>
            −
          </button>
          <input
            id="day-value"
            class="stepper-input"
            type="text"
            inputMode="decimal"
            value={text}
            onFocus={(e) => e.currentTarget.select()}
            onInput={(e) => setText(e.currentTarget.value)}
          />
          <button type="button" aria-label="Więcej" onClick={() => setText(valueText((v ?? 0) + 1))}>
            +
          </button>
        </div>
      </div>
      <div class="grid-2">
        <button type="button" class="btn btn-primary" disabled={!valid} onClick={save}>
          Zapisz
        </button>
        {entry ? (
          <button type="button" class="btn btn-outline" onClick={remove}>
            Usuń wpis
          </button>
        ) : (
          <button type="button" class="btn btn-outline" onClick={onDone}>
            Anuluj
          </button>
        )}
      </div>
    </section>
  );
}

/* ---------- New or edit ---------- */

const UNITS = ['szt.', 'min', 'km'] as const;

function CounterForm({ data, id }: { data: CounterData; id: string | null }) {
  const today = todayKey();
  const existing = id ? data.counters.find((c) => c.id === id) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [unit, setUnit] = useState(existing?.unit ?? 'szt.');
  const [color, setColor] = useState(existing?.color ?? COUNTER_COLORS[data.counters.length % COUNTER_COLORS.length]);
  const [hasStart, setHasStart] = useState(existing?.start != null);
  const [startValue, setStartValue] = useState(existing?.start ? valueText(existing.start.value) : '');
  const [startDate, setStartDate] = useState(existing?.start?.date ?? addDays(today, -1));
  const [since, setSince] = useState(existing?.since ?? today);
  const [limitKind, setLimitKind] = useState<'none' | 'max' | 'min'>(existing?.limit?.kind ?? 'none');
  const [limitAmount, setLimitAmount] = useState(existing?.limit ? valueText(existing.limit.amount) : '');
  const [limitPeriod, setLimitPeriod] = useState<CounterLimit['period']>(existing?.limit?.period ?? 'week');
  const customUnit = !(UNITS as readonly string[]).includes(unit);

  if (id && !existing) return <NotFound />;

  const sv = parseNumber(startValue);
  const la = parseNumber(limitAmount);
  const errors = [
    !name.trim() && 'Podaj nazwę.',
    hasStart && (sv === null || sv < 0) && 'Podaj stan na start.',
    hasStart && !isDateKey(startDate) && 'Podaj datę stanu na start.',
    hasStart && isDateKey(startDate) && startDate >= since && 'Stan na start musi być sprzed pierwszego dnia liczenia.',
    !isDateKey(since) && 'Podaj, od kiedy liczysz.',
    limitKind !== 'none' && (la === null || la <= 0) && 'Podaj wartość limitu.',
  ].filter((e): e is string => typeof e === 'string');

  const save = async () => {
    if (errors.length) return;
    const now = new Date().toISOString();
    const counter: Counter = {
      id: existing?.id ?? newId(),
      name: name.trim(),
      unit: unit.trim() || 'szt.',
      color,
      order: existing?.order ?? data.counters.length,
      limit: limitKind === 'none' ? null : { kind: limitKind, amount: la as number, period: limitPeriod },
      start: hasStart ? { value: sv as number, date: startDate } : null,
      since,
      archived: existing?.archived ?? false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await saveCounterData({ counters: [counter] });
    if (existing) goBack(hrefs.counter(counter.id));
    else navigate(hrefs.counters(), { replace: true });
  };
  const toggleArchive = async () => {
    if (!existing) return;
    await saveCounterData({ counters: [{ ...existing, archived: !existing.archived, updatedAt: new Date().toISOString() }] });
    navigate(hrefs.counters());
  };
  const remove = async () => {
    if (!existing) return;
    if (!window.confirm(`Usunąć licznik „${existing.name}” razem ze wszystkimi wpisami? Tego nie da się cofnąć.`)) return;
    await deleteCounter(existing.id);
    navigate(hrefs.counters(), { replace: true });
  };

  return (
    <main class="screen">
      <TopBar title={existing ? 'Edytuj licznik' : 'Nowy licznik'} back={existing ? hrefs.counter(existing.id) : hrefs.counters()} />
      <section class="card">
        <label class="field">
          <span class="label">Nazwa</span>
          <input class="input" type="text" value={name} placeholder="np. Kawa" onInput={(e) => setName(e.currentTarget.value)} />
        </label>
        <div class="field" role="group" aria-labelledby="unit-label">
          <span class="label" id="unit-label">
            Jednostka
          </span>
          <div class="chips">
            {UNITS.map((u) => (
              <button key={u} type="button" class="chip" aria-pressed={unit === u} onClick={() => setUnit(u)}>
                {u === 'szt.' ? 'sztuki' : u === 'min' ? 'minuty' : 'km'}
              </button>
            ))}
            <button type="button" class="chip" aria-pressed={customUnit} onClick={() => !customUnit && setUnit('')}>
              inna
            </button>
          </div>
          {customUnit && (
            <input class="input" type="text" aria-label="Własna jednostka" value={unit} placeholder="np. strony" onInput={(e) => setUnit(e.currentTarget.value)} />
          )}
        </div>
        <div class="field" role="group" aria-labelledby="color-label">
          <span class="label" id="color-label">
            Kolor
          </span>
          <div class="row" style={{ gap: '10px', flexWrap: 'wrap' }}>
            {COUNTER_COLORS.map((c, i) => (
              <button
                key={c}
                type="button"
                class="color-swatch"
                style={{ background: c }}
                aria-pressed={color === c}
                aria-label={`Kolor ${i + 1}`}
                onClick={() => setColor(c)}
              >
                {color === c && <Icon name="check" size={18} strokeWidth={3} />}
              </button>
            ))}
          </div>
        </div>
        <label class="field">
          <span class="label">Liczę od dnia</span>
          <input class="input" type="date" value={since} max={today} onInput={(e) => setSince(e.currentTarget.value)} />
          <span class="small muted">Dni od tej daty bez wpisu pokażą się jako „brak wpisu”.</span>
        </label>
      </section>

      <section class="card">
        <label class="row" style={{ gap: '12px', minHeight: '44px' }}>
          <input
            type="checkbox"
            checked={hasStart}
            onChange={(e) => setHasStart(e.currentTarget.checked)}
            style={{ width: '20px', height: '20px', margin: 0, accentColor: 'var(--accent)' }}
          />
          <span class="stack" style={{ gap: 0 }}>
            <span style={{ fontWeight: 600 }}>Mam już stan z tego roku</span>
            <span class="small" style={{ color: 'var(--ink-secondary)' }}>
              np. z innej aplikacji; doliczy się do sumy roku, bez podziału na dni
            </span>
          </span>
        </label>
        {hasStart && (
          <div class="grid-2">
            <label class="field">
              <span class="label">Stan na start</span>
              <input class="input" type="text" inputMode="decimal" value={startValue} placeholder="np. 261" onInput={(e) => setStartValue(e.currentTarget.value)} />
            </label>
            <label class="field">
              <span class="label">Stan na dzień</span>
              <input class="input" type="date" value={startDate} max={today} onInput={(e) => setStartDate(e.currentTarget.value)} />
            </label>
          </div>
        )}
      </section>

      <section class="card">
        <div class="field" role="group" aria-labelledby="limit-label">
          <span class="label" id="limit-label">
            Limit
          </span>
          <div class="segmented" style={{ alignSelf: 'flex-start' }}>
            {(
              [
                ['none', 'Brak'],
                ['max', 'Maksimum'],
                ['min', 'Minimum'],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={limitKind === k} onClick={() => setLimitKind(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {limitKind !== 'none' && (
          <div class="row" style={{ gap: '10px', flexWrap: 'wrap' }}>
            <input
              class="input"
              style={{ width: '90px' }}
              type="text"
              inputMode="decimal"
              aria-label="Wartość limitu"
              value={limitAmount}
              placeholder="np. 6"
              onInput={(e) => setLimitAmount(e.currentTarget.value)}
            />
            <span>na</span>
            <div class="chips" role="group" aria-label="Okres limitu">
              {(['day', 'week', 'month'] as const).map((p) => (
                <button key={p} type="button" class="chip" aria-pressed={limitPeriod === p} onClick={() => setLimitPeriod(p)}>
                  {PERIOD_LABEL[p]}
                </button>
              ))}
            </div>
          </div>
        )}
        {limitKind === 'max' && <div class="small muted">Pokażę też serię dni bez tego licznika.</div>}
      </section>

      {errors.length > 0 && name.trim() !== '' && (
        <div class="small" role="alert" style={{ color: 'var(--warn)' }}>
          {errors[0]}
        </div>
      )}
      <button type="button" class="btn btn-primary btn-block" disabled={errors.length > 0} onClick={save}>
        Zapisz licznik
      </button>
      {existing && (
        <div class="grid-2">
          <button type="button" class="btn btn-outline" onClick={toggleArchive}>
            {existing.archived ? 'Przywróć' : 'Archiwizuj'}
          </button>
          <button type="button" class="btn btn-danger" onClick={remove}>
            <Icon name="trash" size={18} />
            Usuń
          </button>
        </div>
      )}
    </main>
  );
}
