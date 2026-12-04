import { useRef, useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { MealEditor } from '../components/MealEditor';
import { mealTitle } from '../components/MealRow';
import { MicPanel } from '../components/MicPanel';
import { toPicked } from '../components/QuickAdd';
import { isTime, longDate, shortDate, todayKey } from '../lib/dates';
import { allProducts, requestPersistentStorage, saveMeal, saveProducts } from '../lib/db';
import {
  addDraft,
  frequentMealFromDraft,
  manualMealFromDraft,
  moveDraftToToday,
  patchDraft,
  setDraftType,
  startDraft,
  togglePicked,
  type AddDraft,
} from '../lib/draft';
import { addPhotos, cancelAnalysis, MAX_PHOTOS, removePhoto, runAnalysis } from '../lib/flow';
import { newId } from '../lib/id';
import { formatGrams, formatNumber, sumItems } from '../lib/nutrition';
import { findProduct, productFromItem } from '../lib/products';
import { hrefs, navigate } from '../lib/router';
import { MODELS, settings } from '../lib/settings';
import { cancelListening, speech, stopListening } from '../lib/speech';
import { MEAL_TYPES, type FoodItem, type MealDraft, type MealType } from '../lib/types';
import { useFrequent } from '../lib/useFrequent';

export function AddMealView() {
  const d = addDraft.value;
  const close = (date: string = d.date) => {
    cancelListening();
    cancelAnalysis();
    startDraft();
    navigate(date === todayKey() ? hrefs.today() : hrefs.day(date), { replace: true });
  };

  if (d.phase === 'analyzing') return <Analyzing />;
  if (d.phase === 'review' && d.meal) return <Review meal={d.meal} error={d.error} onClose={close} />;
  return <Compose d={d} onClose={close} />;
}

function Compose({ d, onClose }: { d: AddDraft; onClose: () => void }) {
  const hasKey = settings.value.apiKey !== '';
  const today = todayKey();
  const otherDay = d.date !== today;
  const dayShort = shortDate(d.date);
  const listening = speech.value.listening && speech.value.target === 'description';
  const hasInput = d.description.trim() !== '' || d.photos.length > 0 || listening;
  const canAnalyze = hasKey && hasInput;
  const pickedKcal = d.picked.reduce((sum, p) => sum + p.kcal, 0);
  // Only picked foods: nothing for the AI to count, go straight to the review.
  const onlyPicked = d.picked.length > 0 && !hasInput;
  const analyze = async () => {
    await stopListening();
    void runAnalysis();
  };
  const usePicked = () => patchDraft({ phase: 'review', meal: frequentMealFromDraft(addDraft.value), error: null });
  const manual = async () => {
    await stopListening();
    const current = addDraft.value;
    patchDraft({ phase: 'review', meal: manualMealFromDraft(current), error: null });
  };

  return (
    <>
      <main class="screen" style={{ paddingBottom: 'calc(160px + var(--safe-bottom))' }}>
        <header class="topbar">
          <button type="button" class="round-btn" aria-label="Zamknij" onClick={() => onClose()}>
            <Icon name="close" size={20} />
          </button>
          <h1>Nowy posiłek</h1>
          <span class="spacer-44" />
        </header>

        {otherDay && (
          <div class="day-banner" role="status">
            <span>
              <span class="small" style={{ fontWeight: 700, color: 'var(--warn)' }}>
                Dodajesz do:
              </span>
              <strong>{longDate(d.date)}</strong>
              <span class="small muted">to {d.date < today ? 'inny dzień niż dziś' : 'nie dziś'}</span>
            </span>
            <button type="button" class="btn btn-outline btn-small" style={{ flex: 'none' }} onClick={() => moveDraftToToday()}>
              Zmień na dziś
            </button>
          </div>
        )}

        <fieldset class="field" style={{ border: 'none', margin: 0, padding: 0 }}>
          <legend class="label" style={{ padding: 0, marginBottom: '8px' }}>
            Rodzaj posiłku
          </legend>
          <div class="chips">
            {MEAL_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                class="chip"
                aria-pressed={d.type === t.id}
                onClick={() => setDraftType(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </fieldset>

        {otherDay && (
          <div class="field">
            <label class="label" for="draft-time">
              Godzina (typowa dla: {MEAL_TYPES.find((t) => t.id === d.type)?.label.toLowerCase()})
            </label>
            <input
              id="draft-time"
              class="input"
              type="time"
              value={d.time}
              style={{ maxWidth: '160px' }}
              onInput={(e) => isTime(e.currentTarget.value) && patchDraft({ time: e.currentTarget.value })}
            />
          </div>
        )}

        <FrequentPicker d={d} explain={hasKey && hasInput} />

        <div class="field">
          <label class="label" for="description">
            {d.picked.length > 0 ? 'Coś jeszcze? (mów lub pisz)' : 'Opis (mów lub pisz)'}
          </label>
          <textarea
            id="description"
            class={listening ? 'textarea active' : 'textarea'}
            rows={3}
            value={d.description}
            placeholder="np. Na obiad zjadłem pierś z kurczaka, około 150 g, woreczek ryżu i surówkę z marchewki"
            onInput={(e) => patchDraft({ description: e.currentTarget.value })}
          />
        </div>

        <MicPanel
          target="description"
          value={d.description}
          onText={(description) => patchDraft({ description })}
          idleTitle="Dotknij i powiedz, co zjadłeś"
          idleHint="Podaj gramy lub miary, jeśli je znasz: „150 gramów”, „szklanka”, „pół talerza”."
        />

        {d.error && (
          <div class="error" role="alert">
            <strong>Nie udało się.</strong> {d.error}
          </div>
        )}

        <PhotoStrip photos={d.photos} />

        {!hasKey && (
          <div class="notice">
            <div class="notice-title">
              <Icon name="key" size={16} />
              Brak klucza API
            </div>
            <p style={{ margin: 0 }}>
              Analiza AI wymaga klucza API Anthropic. <a href={hrefs.settings()}>Dodaj go w Ustawieniach</a>. Bez klucza
              możesz wpisać posiłek ręcznie.
            </p>
          </div>
        )}
      </main>

      <div class="footer">
        {onlyPicked ? (
          <button type="button" class="btn btn-primary" onClick={usePicked}>
            <Icon name="check" size={20} strokeWidth={2.5} />
            Dalej z wybranymi · {formatNumber(pickedKcal)} kcal{otherDay ? ` · ${dayShort}` : ''}
          </button>
        ) : (
          <button type="button" class="btn btn-primary" disabled={!canAnalyze} onClick={analyze}>
            <Icon name="analyze" size={20} />
            {otherDay ? `Policz kalorie na ${dayShort}` : 'Policz kalorie'}
          </button>
        )}
        <button type="button" class="btn btn-ghost" onClick={manual}>
          Wpisz ręcznie, bez AI
        </button>
      </div>
    </>
  );
}

const AT_MEAL: Record<MealType, string> = {
  breakfast: 'przy śniadaniu',
  second_breakfast: 'przy II śniadaniu',
  lunch: 'przy obiedzie',
  afternoon_snack: 'przy podwieczorku',
  dinner: 'przy kolacji',
  snack: 'przy przekąsce',
};

/** How many frequent foods the compose step offers for the chosen meal type. */
const PICKER_LIMIT = 8;

/** Frequent foods for the chosen meal type; picked ones are added to the meal without AI. */
function FrequentPicker({ d, explain }: { d: AddDraft; explain: boolean }) {
  const list = useFrequent({ today: d.date, context: { type: d.type }, contextOnly: true, limit: PICKER_LIMIT });
  const picked = new Set(d.picked.map((p) => p.key));
  // Picked foods stay visible even when they are not frequent for a newly chosen meal type.
  const shown = [...d.picked, ...(list ?? []).filter((s) => !picked.has(s.key)).map(toPicked)];
  if (shown.length === 0) return null;
  const title = `Częste ${AT_MEAL[d.type]}`;
  const kcal = d.picked.reduce((sum, p) => sum + p.kcal, 0);
  return (
    <section class="card" aria-label={title} style={{ gap: '10px' }}>
      <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>{title}</h2>
      <div class="chips">
        {shown.map((s) => (
          <button key={s.key} type="button" class="chip chip-check" aria-pressed={picked.has(s.key)} onClick={() => togglePicked(s)}>
            {picked.has(s.key) && <Icon name="check" size={16} strokeWidth={3} />}
            {s.title} · {formatNumber(s.kcal)}
          </button>
        ))}
      </div>
      {d.picked.length > 0 && (
        <div class="small" style={{ fontWeight: 700, color: 'var(--accent)' }}>
          Wybrane: {d.picked.length} · {formatNumber(kcal)} kcal
        </div>
      )}
      {d.picked.length > 0 && explain && (
        <div class="small muted">AI policzy opis, a wybrane dołączą do wyniku bez zmian.</div>
      )}
    </section>
  );
}

function PhotoStrip({ photos }: { photos: AddDraft['photos'] }) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const full = photos.length >= MAX_PHOTOS;
  const onPick = (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    void addPhotos(input.files).finally(() => {
      input.value = '';
    });
  };

  return (
    <section class="stack" aria-label="Zdjęcia">
      <div class="label">Zdjęcia (opcjonalnie, do {MAX_PHOTOS})</div>
      <div class="photo-strip">
        {photos.map((p, i) => (
          <div key={p.id} class="photo">
            <img src={p.thumb} alt={`Zdjęcie ${i + 1}`} />
            <button type="button" class="photo-remove" aria-label={`Usuń zdjęcie ${i + 1}`} onClick={() => removePhoto(p.id)}>
              <Icon name="close" size={14} strokeWidth={2.5} />
            </button>
          </div>
        ))}
        {!full && (
          <>
            <button type="button" class="photo-add" onClick={() => cameraRef.current?.click()}>
              <Icon name="camera" />
              Aparat
            </button>
            <button type="button" class="photo-add" onClick={() => galleryRef.current?.click()}>
              <Icon name="image" />
              Galeria
            </button>
          </>
        )}
      </div>
      <input ref={cameraRef} class="visually-hidden" type="file" accept="image/*" capture="environment" tabIndex={-1} aria-hidden="true" onChange={onPick} />
      <input ref={galleryRef} class="visually-hidden" type="file" accept="image/*" multiple tabIndex={-1} aria-hidden="true" onChange={onPick} />
    </section>
  );
}

function Analyzing() {
  const model = MODELS.find((m) => m.id === settings.value.model)?.label ?? settings.value.model;
  return (
    <main class="screen" style={{ minHeight: '100dvh', justifyContent: 'center' }}>
      <section class="card" style={{ alignItems: 'center', textAlign: 'center', padding: '32px 20px', gap: '16px' }} aria-live="polite">
        <div class="spinner" aria-hidden="true" />
        <div style={{ fontSize: '18px', fontWeight: 700 }}>Liczę kalorie…</div>
        <div class="muted" style={{ fontSize: '14px' }}>
          {model} analizuje opis i zdjęcia. To zwykle trwa kilka sekund.
        </div>
        <button type="button" class="btn btn-ghost" onClick={cancelAnalysis}>
          Anuluj
        </button>
      </section>
    </main>
  );
}

function Review({ meal, error, onClose }: { meal: MealDraft; error: string | null; onClose: (date?: string) => void }) {
  const [correction, setCorrectionState] = useState('');
  // Dictation updates arrive between renders; the ref always holds the latest text.
  const correctionRef = useRef('');
  const setCorrection = (text: string) => {
    correctionRef.current = text;
    setCorrectionState(text);
  };
  const recalculate = async () => {
    await stopListening();
    const text = correctionRef.current.trim();
    if (text) void runAnalysis(text);
  };
  const correcting = speech.value.listening && speech.value.target === 'correction';
  const total = sumItems(meal.items).kcal;
  const canSave = meal.items.length > 0 || meal.name.trim() !== '';
  const hasKey = settings.value.apiKey !== '';

  const save = async () => {
    const now = new Date().toISOString();
    const items = meal.items.filter((i) => i.name.trim() || i.kcal > 0);
    await saveMeal({
      ...meal,
      name: mealTitle({ ...meal, items }),
      items,
      id: newId(),
      createdAt: now,
      updatedAt: now,
    });
    void requestPersistentStorage();
    onClose(meal.date);
  };

  return (
    <>
      <main class="screen with-footer">
        <header class="topbar">
          <button
            type="button"
            class="round-btn"
            aria-label="Wróć do opisu"
            onClick={() => {
              cancelListening();
              patchDraft({ phase: 'compose', meal: null, error: null });
            }}
          >
            <Icon name="chevronLeft" />
          </button>
          <h1>Sprawdź i zapisz</h1>
          <span class="spacer-44" />
        </header>

        {error && (
          <div class="error" role="alert">
            <strong>Nie udało się.</strong> {error}
          </div>
        )}

        <MealEditor
          value={meal}
          onChange={(m) => patchDraft({ meal: m })}
          initiallyOpen={meal.source === 'manual' ? (meal.items.at(-1)?.id ?? null) : null}
        />

        <RememberCard />

        {hasKey && meal.source === 'ai' && (
          <section class="card" aria-label="Poprawka">
            <label for="correction" style={{ fontSize: '16px', fontWeight: 700 }}>
              Coś się nie zgadza?
            </label>
            <textarea
              id="correction"
              class={correcting ? 'textarea active' : 'textarea'}
              rows={2}
              value={correction}
              placeholder="np. ryżu było pół woreczka, kurczak był smażony"
              onInput={(e) => setCorrection(e.currentTarget.value)}
            />
            <MicPanel
              target="correction"
              value={correction}
              onText={setCorrection}
              idleTitle="Popraw głosem"
              idleHint="Powiedz, co się nie zgadza, a AI przeliczy posiłek."
            />
            <button
              type="button"
              class="btn btn-outline"
              disabled={!correction.trim() && !correcting}
              onClick={recalculate}
            >
              <Icon name="analyze" size={20} />
              Popraw i przelicz
            </button>
          </section>
        )}
      </main>
      <div class="footer">
        <button type="button" class="btn btn-primary" disabled={!canSave} onClick={save}>
          <Icon name="check" size={20} strokeWidth={2.5} />
          Zapisz posiłek · {formatNumber(total)} kcal
        </button>
      </div>
    </>
  );
}

/** "Zapamiętać na przyszłość?": after a correction, offers to keep the corrected food in "Moje produkty". */
function RememberCard() {
  const items = addDraft.value.remember;
  const [saved, setSaved] = useState<string[]>([]);
  if (items.length === 0 && saved.length === 0) return null;
  const drop = (item: FoodItem) => patchDraft({ remember: addDraft.value.remember.filter((i) => i.id !== item.id) });
  const remember = async (item: FoodItem) => {
    const existing = findProduct(await allProducts(), item.name);
    await saveProducts([productFromItem(item, existing)]);
    setSaved([...saved, item.name.trim()]);
    drop(item);
  };
  return (
    <section class="card remember" aria-label="Zapamiętać na przyszłość?">
      {items.map((item) => (
        <div key={item.id} class="stack" style={{ gap: '8px' }}>
          <div style={{ fontSize: '16px', fontWeight: 800 }}>Zapamiętać na przyszłość?</div>
          <div style={{ fontSize: '15px' }}>
            <strong>{item.name}</strong>: {item.portion.trim() || `${formatGrams(item.grams)} g`} = {formatNumber(item.kcal)} kcal
          </div>
          <div class="small muted">AI użyje tej wartości przy kolejnych posiłkach, zamiast szacować.</div>
          <div class="grid-2">
            <button type="button" class="btn btn-primary" onClick={() => remember(item)}>
              Zapamiętaj
            </button>
            <button type="button" class="btn btn-ghost" onClick={() => drop(item)}>
              Nie teraz
            </button>
          </div>
        </div>
      ))}
      {saved.length > 0 && (
        <div role="status" class="row small" style={{ gap: '6px', color: 'var(--accent)', fontWeight: 700 }}>
          <Icon name="check" size={16} strokeWidth={3} />
          Zapamiętano w Moich produktach: {saved.join(', ')}
        </div>
      )}
    </section>
  );
}
