import { useEffect, useRef, useState } from 'preact/hooks';
import { addSheet, closeAddSheet, type SheetRequest } from '../lib/addSheet';
import { dayTitle, isTime, shortDate, timeOf, todayKey } from '../lib/dates';
import { requestPersistentStorage, saveMeal } from '../lib/db';
import { startReview } from '../lib/draft';
import { newId } from '../lib/id';
import { formatNumber, mealTypeForTime, servingItems, sumItems } from '../lib/nutrition';
import { hrefs, navigate, route } from '../lib/router';
import { MEAL_TYPES, mealTypeLabel, type MealDraft, type MealType } from '../lib/types';
import { Icon } from './Icon';

const PORTIONS = [50, 75, 100, 125, 150] as const;
const MAX_COUNT = 9;

/** Bottom sheet to add a frequent meal (or an earlier one) with a count and portion, without AI. */
export function AddSheetHost() {
  const req = addSheet.value;
  if (!req) return null;
  return <AddSheet key={`${req.title}|${req.versions.length}|${req.date ?? ''}`} req={req} />;
}

function AddSheet({ req }: { req: SheetRequest }) {
  const now = new Date();
  const today = todayKey(now);
  const [version, setVersion] = useState(0);
  const [count, setCount] = useState(1);
  const [percent, setPercent] = useState<number>(100);
  const [date, setDate] = useState(req.date ?? today);
  const [time, setTime] = useState(timeOf(now));
  const [type, setType] = useState<MealType>(mealTypeForTime(now.getHours(), now.getMinutes()));
  const [editWhen, setEditWhen] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeAddSheet();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const items = servingItems(req.versions[version]?.items ?? [], count, percent);
  const kcal = sumItems(items).kcal;
  const draft = (): MealDraft => ({
    ...req.base,
    name: req.title,
    type,
    date,
    time: isTime(time) ? time : timeOf(new Date()),
    items: items.map((i) => ({ ...i, id: newId() })),
  });

  const add = async () => {
    const stamp = new Date().toISOString();
    await saveMeal({ ...draft(), id: newId(), createdAt: stamp, updatedAt: stamp });
    void requestPersistentStorage();
    closeAddSheet();
    // Added to another day than the one on screen: show where it went.
    const r = route.value;
    const shown = r.name === 'day' ? (r.date ?? today) : null;
    if (shown !== date) navigate(date === today ? hrefs.today() : hrefs.day(date));
  };

  const edit = () => {
    startReview(draft());
    closeAddSheet();
    navigate(hrefs.add());
  };

  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && closeAddSheet()}>
      <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="sheet-grip" aria-hidden="true" />
        <div class="row-between" style={{ alignItems: 'flex-start', gap: '12px' }}>
          <div class="stack" style={{ gap: '2px', minWidth: 0 }}>
            <h2 id="sheet-title" ref={titleRef} tabIndex={-1} style={{ margin: 0, fontSize: '20px', fontWeight: 800, lineHeight: 1.25 }}>
              {req.title}
            </h2>
            {req.subtitle && <span class="small muted">{req.subtitle}</span>}
          </div>
          <button type="button" class="round-btn" style={{ background: 'var(--surface-2)', flex: 'none' }} aria-label="Zamknij" onClick={closeAddSheet}>
            <Icon name="close" size={20} />
          </button>
        </div>

        {req.versions.length > 1 && (
          <div class="stack" role="group" aria-label="Wersja" style={{ gap: '8px' }}>
            <span class="sheet-label">Wersja</span>
            <div class="chips">
              {req.versions.map((v, i) => (
                <button key={v.label} type="button" class="chip" aria-pressed={i === version} onClick={() => setVersion(i)}>
                  {v.label} · {formatNumber(sumItems(v.items).kcal)} kcal
                </button>
              ))}
            </div>
          </div>
        )}

        <div class="row-between" style={{ gap: '12px' }}>
          <span class="sheet-label" id="sheet-count">
            Ilość
          </span>
          <div class="stepper" role="group" aria-labelledby="sheet-count">
            <button type="button" aria-label="Mniej" disabled={count <= 1} onClick={() => setCount(count - 1)}>
              −
            </button>
            <output aria-live="polite">{count}×</output>
            <button type="button" aria-label="Więcej" disabled={count >= MAX_COUNT} onClick={() => setCount(count + 1)}>
              +
            </button>
          </div>
        </div>

        <div class="stack" role="group" aria-label="Porcja" style={{ gap: '8px' }}>
          <span class="sheet-label">Porcja</span>
          <div class="sheet-portions">
            {PORTIONS.map((p) => (
              <button key={p} type="button" class="chip" aria-pressed={p === percent} onClick={() => setPercent(p)}>
                {p}%
              </button>
            ))}
          </div>
        </div>

        <ul class="sheet-items" aria-label="Składniki">
          {items.map((i) => (
            <li key={i.id}>
              <span>
                {i.name}
                {i.portion.trim() && <span class="muted"> · {i.portion}</span>}
              </span>
              <strong>{formatNumber(i.kcal)}</strong>
            </li>
          ))}
        </ul>

        {editWhen ? (
          <div class="stack" style={{ gap: '10px' }}>
            <div class="grid-2">
              <label class="field">
                <span class="label">Dzień</span>
                <input class="input" type="date" value={date} max={today} onInput={(e) => e.currentTarget.value && setDate(e.currentTarget.value)} />
              </label>
              <label class="field">
                <span class="label">Godzina</span>
                <input class="input" type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} />
              </label>
            </div>
            <div class="chips" role="group" aria-label="Rodzaj posiłku">
              {MEAL_TYPES.map((t) => (
                <button key={t.id} type="button" class="chip" aria-pressed={t.id === type} onClick={() => setType(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div class="row-between sheet-when">
            <span>
              <strong>{date === today ? 'Dziś' : `${dayTitle(date, today)}, ${shortDate(date)}`}</strong> · {time} · {mealTypeLabel(type)}
            </span>
            <button type="button" class="btn btn-ghost btn-small" onClick={() => setEditWhen(true)}>
              Zmień
            </button>
          </div>
        )}

        <div class="stack" style={{ gap: '4px' }}>
          <button type="button" class="btn btn-primary" disabled={items.length === 0} onClick={add}>
            <Icon name="plus" size={20} strokeWidth={2.5} />
            {date === today ? 'Dodaj' : `Dodaj do ${shortDate(date)}`} · {formatNumber(kcal)} kcal
          </button>
          <button type="button" class="btn btn-ghost" onClick={edit}>
            Edytuj składniki
          </button>
        </div>
      </section>
    </div>
  );
}
