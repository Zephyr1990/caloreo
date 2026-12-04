import { addDays } from './dates';
import { baseName, FREQUENT_MIN_COUNT, FREQUENT_WINDOW_DAYS } from './frequent';
import { newId } from './id';
import type { FoodItem, Meal, Product } from './types';

/** Products with calories, in the shape sent to the AI. */
export function productFacts(products: readonly Product[]): { name: string; portion: string; grams: number | null; kcal: number }[] {
  return products
    .filter((p): p is Product & { kcal: number } => p.kcal !== null && p.name.trim() !== '')
    .map((p) => ({ name: p.name.trim(), portion: p.portion.trim(), grams: p.grams, kcal: p.kcal }));
}

/** The product for the same food (names compared like frequent foods), if any. */
export function findProduct(products: readonly Product[], name: string): Product | undefined {
  const key = baseName(name);
  return products.find((p) => baseName(p.name) === key);
}

/** A product from an item as it is in a meal: name, portion, grams and calories. */
export function productFromItem(item: FoodItem, existing?: Product, now: string = new Date().toISOString()): Product {
  const grams = item.grams > 0 ? Math.round(item.grams * 10) / 10 : null;
  return {
    id: existing?.id ?? newId(),
    name: item.name.trim(),
    portion: item.portion.trim() || (grams !== null ? `${grams} g` : '1 porcja'),
    grams,
    kcal: Math.round(item.kcal),
    updatedAt: now,
  };
}

/**
 * Items worth remembering after a correction: the same food as before, with calories changed by
 * more than 10% (the correction was about it). New items count too when the correction added them.
 */
export function rememberCandidates(previous: readonly FoodItem[], next: readonly FoodItem[], products: readonly Product[]): FoodItem[] {
  const before = new Map(previous.map((i) => [baseName(i.name), i]));
  return next.filter((i) => {
    if (!i.name.trim() || i.kcal <= 0) return false;
    const was = before.get(baseName(i.name));
    if (was && Math.abs(i.kcal - was.kcal) <= Math.max(10, was.kcal * 0.1)) return false;
    const known = findProduct(products, i.name);
    return !known || known.kcal === null || Math.abs((known.kcal ?? 0) - i.kcal) > 1;
  });
}

export interface ProductHint {
  item: FoodItem;
  count: number;
}

/**
 * Foods eaten on their own at least FREQUENT_MIN_COUNT times in the window with the same calories
 * each time, and not yet among the products: likely a packaged food worth saving.
 */
export function productHints(meals: readonly Meal[], products: readonly Product[], today: string): ProductHint[] {
  const from = addDays(today, -(FREQUENT_WINDOW_DAYS - 1));
  const groups = new Map<string, FoodItem[]>();
  for (const m of [...meals].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))) {
    if (m.date < from || m.date > today) continue;
    const named = m.items.filter((i) => i.name.trim());
    if (named.length !== 1) continue;
    const key = baseName(named[0].name);
    groups.set(key, [...(groups.get(key) ?? []), named[0]]);
  }
  const out: ProductHint[] = [];
  for (const list of groups.values()) {
    const last = list[list.length - 1];
    if (list.length < FREQUENT_MIN_COUNT || last.kcal <= 0) continue;
    const same = list.filter((i) => Math.abs(i.kcal - last.kcal) <= 1).length;
    if (same < FREQUENT_MIN_COUNT) continue;
    if (findProduct(products, last.name)) continue;
    out.push({ item: last, count: same });
  }
  return out.sort((a, b) => b.count - a.count || a.item.name.localeCompare(b.item.name, 'pl'));
}
