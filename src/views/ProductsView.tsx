import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../components/Icon';
import { parseNumber } from '../components/NumberField';
import { addDays, todayKey } from '../lib/dates';
import { allProducts, deleteProduct, mealsInRange, mealsVersion, productsVersion, saveProducts } from '../lib/db';
import { FREQUENT_WINDOW_DAYS } from '../lib/frequent';
import { newId } from '../lib/id';
import { formatGrams, formatNumber } from '../lib/nutrition';
import { productFromItem, productHints, type ProductHint } from '../lib/products';
import { hrefs, navigate } from '../lib/router';
import type { Meal, Product } from '../lib/types';

/** All products, sorted by name; reloads after every change. null while loading. */
export function useProducts(): Product[] | null {
  const version = productsVersion.value;
  const [list, setList] = useState<Product[] | null>(null);
  useEffect(() => {
    let alive = true;
    allProducts().then((p) => alive && setList(p));
    return () => {
      alive = false;
    };
  }, [version]);
  return list;
}

function useRecentMeals(today: string): Meal[] | null {
  const version = mealsVersion.value;
  const [meals, setMeals] = useState<Meal[] | null>(null);
  useEffect(() => {
    let alive = true;
    mealsInRange(addDays(today, -(FREQUENT_WINDOW_DAYS - 1)), today).then((m) => alive && setMeals(m));
    return () => {
      alive = false;
    };
  }, [today, version]);
  return meals;
}

/** "1 kromka · 35 g" */
function portionText(p: Pick<Product, 'portion' | 'grams'>): string {
  const grams = p.grams !== null ? `${formatGrams(p.grams)} g` : '';
  if (!p.portion.trim()) return grams;
  return grams && !p.portion.includes(grams) ? `${p.portion} · ${grams}` : p.portion;
}

export function ProductsView() {
  const today = todayKey();
  const products = useProducts();
  const meals = useRecentMeals(today);
  const [editing, setEditing] = useState<string | null>(null);
  const hints = products && meals ? productHints(meals, products, today).slice(0, 6) : [];
  const back = () => (history.length > 1 ? history.back() : navigate(hrefs.settings()));

  const [draft, setDraft] = useState<Product | null>(null);
  const addEmpty = () => {
    setEditing(null);
    setDraft({ id: newId(), name: '', portion: '1 porcja', grams: null, kcal: null, updatedAt: '' });
  };

  return (
    <main class="screen">
      <header class="topbar">
        <button type="button" class="round-btn" aria-label="Wróć" onClick={back}>
          <Icon name="chevronLeft" />
        </button>
        <h1>Moje produkty</h1>
        <span class="spacer-44" />
      </header>
      <p style={{ margin: 0, padding: '0 4px', fontSize: '15px', lineHeight: 1.5, color: 'var(--ink-2)' }}>
        AI używa tych wartości zamiast szacować. Dodaj to, co jesz często i znasz z opakowania lub wagi, np. kromkę swojego
        chleba albo plaster sera.
      </p>

      {products && products.length > 0 && (
        <section class="list-card" aria-label="Produkty">
          {products.map((p) =>
            editing === p.id ? (
              <ProductForm key={p.id} product={p} onDone={() => setEditing(null)} />
            ) : (
              <button key={p.id} type="button" class="product-row" onClick={() => (setEditing(p.id), setDraft(null))}>
                <span class="stack" style={{ gap: '2px', minWidth: 0 }}>
                  <span style={{ fontSize: '15px', fontWeight: 700 }}>{p.name || 'Bez nazwy'}</span>
                  <span class="small" style={{ color: 'var(--ink-secondary)' }}>
                    {portionText(p)}
                    {(p.kcal === null || p.grams === null) && ' · do uzupełnienia'}
                  </span>
                </span>
                {p.kcal === null ? (
                  <span class="tag" style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}>
                    Uzupełnij
                  </span>
                ) : (
                  <span style={{ fontSize: '16px', fontWeight: 700, whiteSpace: 'nowrap' }}>{formatNumber(p.kcal)} kcal</span>
                )}
              </button>
            ),
          )}
        </section>
      )}

      {products && products.length === 0 && !draft && <div class="empty">Brak produktów. Dodaj pierwszy poniżej.</div>}

      {draft ? (
        <section class="list-card" aria-label="Nowy produkt">
          <ProductForm key={draft.id} product={draft} isNew onDone={() => setDraft(null)} />
        </section>
      ) : (
        <button type="button" class="btn btn-dashed" onClick={addEmpty}>
          <Icon name="plus" size={20} />
          Dodaj produkt
        </button>
      )}

      {hints.length > 0 && (
        <section class="stack" aria-label="Z Twoich wpisów">
          <h2 class="section-label">Z Twoich wpisów</h2>
          <div class="list-card">
            {hints.map((h) => (
              <HintRow key={h.item.name} hint={h} />
            ))}
          </div>
          <div class="small muted" style={{ padding: '0 4px' }}>
            Jedzone osobno co najmniej 3 razy, za każdym razem z tymi samymi kaloriami.
          </div>
        </section>
      )}
    </main>
  );
}

function HintRow({ hint }: { hint: ProductHint }) {
  const { item } = hint;
  return (
    <div class="frequent-row">
      <span class="stack" style={{ gap: '2px', flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: '15px', fontWeight: 700 }}>{item.name}</span>
        <span class="small" style={{ color: 'var(--ink-secondary)' }}>
          {item.portion.trim() || `${formatGrams(item.grams)} g`} · {formatNumber(item.kcal)} kcal · {hint.count} razy
        </span>
      </span>
      <button
        type="button"
        class="btn btn-outline btn-small"
        aria-label={`Dodaj do produktów: ${item.name}`}
        onClick={() => void saveProducts([productFromItem(item)])}
      >
        Dodaj
      </button>
    </div>
  );
}

function ProductForm({ product, isNew, onDone }: { product: Product; isNew?: boolean; onDone: () => void }) {
  const [name, setName] = useState(product.name);
  const [portion, setPortion] = useState(product.portion);
  const [grams, setGrams] = useState(product.grams === null ? '' : String(product.grams).replace('.', ','));
  const [kcal, setKcal] = useState(product.kcal === null ? '' : String(product.kcal));
  const g = parseNumber(grams);
  const k = parseNumber(kcal);
  const valid = name.trim() !== '' && (grams.trim() === '' || g !== null) && (kcal.trim() === '' || k !== null);

  const save = async () => {
    if (!valid) return;
    await saveProducts([
      {
        ...product,
        name: name.trim(),
        portion: portion.trim(),
        grams: grams.trim() === '' ? null : g,
        kcal: kcal.trim() === '' ? null : Math.round(k as number),
        updatedAt: new Date().toISOString(),
      },
    ]);
    onDone();
  };
  const remove = async () => {
    if (isNew) return onDone();
    if (product.name && !window.confirm(`Usunąć „${product.name}” z Moich produktów?`)) return;
    await deleteProduct(product.id);
    onDone();
  };

  return (
    <div class="product-form" role="group" aria-label={`Edycja: ${product.name || 'nowy produkt'}`}>
      <label class="field">
        <span class="label">Nazwa</span>
        <input class="input" type="text" value={name} placeholder="np. Kromka chleba na zakwasie" onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span class="label">Porcja</span>
        <input class="input" type="text" value={portion} placeholder="np. 1 kromka" onInput={(e) => setPortion(e.currentTarget.value)} />
      </label>
      <div class="grid-2">
        <label class="field">
          <span class="label">Waga porcji (g)</span>
          <input class="input" type="text" inputMode="decimal" value={grams} placeholder="np. 35" onInput={(e) => setGrams(e.currentTarget.value)} />
        </label>
        <label class="field">
          <span class="label">Kalorie porcji</span>
          <input class="input" type="text" inputMode="numeric" value={kcal} placeholder="np. 85" onInput={(e) => setKcal(e.currentTarget.value)} />
        </label>
      </div>
      <div class="small muted">Bez kalorii produkt czeka na uzupełnienie i nie trafia do AI.</div>
      <div class="grid-2">
        <button type="button" class="btn btn-primary" disabled={!valid} onClick={save}>
          Zapisz
        </button>
        {isNew ? (
          <button type="button" class="btn btn-outline" onClick={onDone}>
            Anuluj
          </button>
        ) : (
          <button type="button" class="btn btn-danger" onClick={remove}>
            <Icon name="trash" size={18} />
            Usuń
          </button>
        )}
      </div>
    </div>
  );
}
