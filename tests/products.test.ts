import { describe, expect, it } from 'vitest';
import { buildUserContent } from '../src/lib/analyze';
import { addDays } from '../src/lib/dates';
import { findProduct, productFacts, productFromItem, productHints, rememberCandidates } from '../src/lib/products';
import type { FoodItem, Meal, Product } from '../src/lib/types';

const TODAY = '2026-12-04';

function item(name: string, kcal: number, extra: Partial<FoodItem> = {}): FoodItem {
  return { id: name, name, portion: '', grams: 35, kcal, protein: 1, fat: 1, carbs: 1, ...extra };
}

function product(name: string, kcal: number | null): Product {
  return { id: name, name, portion: '1 kromka', grams: 35, kcal, updatedAt: '' };
}

function meal(daysAgo: number, items: FoodItem[]): Meal {
  return {
    id: `${daysAgo}-${items[0].name}`,
    name: '',
    type: 'breakfast',
    date: addDays(TODAY, -daysAgo),
    time: '08:00',
    description: '',
    items,
    notes: '',
    confidence: null,
    source: 'ai',
    model: null,
    thumbnail: null,
    createdAt: '',
    updatedAt: '',
  };
}

describe('products', () => {
  it('sends only named products with calories to the AI', () => {
    expect(productFacts([product('Chleb na zakwasie', 85), product('Ser', null), product(' ', 10)])).toEqual([
      { name: 'Chleb na zakwasie', portion: '1 kromka', grams: 35, kcal: 85 },
    ]);
    const text = buildUserContent({ description: 'kanapka', photos: [], mealType: 'breakfast', products: productFacts([product('Chleb', 85)]) });
    expect(JSON.stringify(text)).toContain('Moje produkty');
    expect(JSON.stringify(text)).toContain('\\"kcal\\":85');
  });

  it('matches names ignoring case and portions in brackets', () => {
    expect(findProduct([product('Chleb na zakwasie', 85)], 'chleb na zakwasie (2 kromki)')?.kcal).toBe(85);
  });

  it('turns an item into a product and keeps the id of the one it replaces', () => {
    const p = productFromItem(item('Ser gouda', 54.6, { portion: '1 plaster', grams: 15 }), product('Ser gouda', null), 'now');
    expect(p).toEqual({ id: 'Ser gouda', name: 'Ser gouda', portion: '1 plaster', grams: 15, kcal: 55, updatedAt: 'now' });
  });

  it('suggests remembering items whose calories a correction changed', () => {
    const before = [item('Chleb', 160), item('Szynka', 60), item('Masło', 70)];
    const after = [item('Chleb', 170), item('Szynka', 30), item('Ogórek', 5)];
    expect(rememberCandidates(before, after, []).map((i) => i.name)).toEqual(['Szynka', 'Ogórek']);
    expect(rememberCandidates(before, after, [product('Szynka', 30)]).map((i) => i.name)).toEqual(['Ogórek']);
  });

  it('hints foods eaten alone 3 times with the same calories', () => {
    const meals = [
      meal(1, [item('Skyr', 120)]),
      meal(2, [item('Skyr', 120)]),
      meal(3, [item('skyr', 120)]),
      meal(4, [item('Banan', 100)]),
      meal(5, [item('Banan', 120)]),
      meal(6, [item('Banan', 90)]),
      meal(7, [item('Jogurt', 80), item('Musli', 200)]),
    ];
    expect(productHints(meals, [], TODAY).map((h) => [h.item.name, h.count])).toEqual([['Skyr', 3]]);
    expect(productHints(meals, [product('Skyr', 120)], TODAY)).toEqual([]);
  });
});
