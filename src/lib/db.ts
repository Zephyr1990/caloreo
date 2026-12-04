import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { signal } from '@preact/signals';
import type { ActivityEntry, Counter, CounterDay, CounterEntry, DayGoal, Meal, Product, WeightEntry } from './types';

interface CaloreoDB extends DBSchema {
  meals: {
    key: string;
    value: Meal;
    indexes: { 'by-date': string };
  };
  weights: {
    key: string;
    value: WeightEntry;
  };
  activity: {
    key: string;
    value: ActivityEntry;
  };
  dayGoals: {
    key: string;
    value: DayGoal;
  };
  products: {
    key: string;
    value: Product;
  };
  counters: {
    key: string;
    value: Counter;
  };
  counterEntries: {
    key: string;
    value: CounterEntry;
    indexes: { 'by-counter': string; 'by-date': string };
  };
  counterDays: {
    key: string;
    value: CounterDay;
  };
}

export const DB_NAME = 'caloreo';
export const DB_VERSION = 3;

let dbPromise: Promise<IDBPDatabase<CaloreoDB>> | null = null;

function db(): Promise<IDBPDatabase<CaloreoDB>> {
  dbPromise ??= openDB<CaloreoDB>(DB_NAME, DB_VERSION, {
    // Each step only adds stores, so upgrading never touches existing meals.
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        const store = database.createObjectStore('meals', { keyPath: 'id' });
        store.createIndex('by-date', 'date');
      }
      if (oldVersion < 2) {
        database.createObjectStore('weights', { keyPath: 'date' });
        database.createObjectStore('activity', { keyPath: 'date' });
      }
      if (oldVersion < 3) {
        database.createObjectStore('dayGoals', { keyPath: 'date' });
        database.createObjectStore('products', { keyPath: 'id' });
        database.createObjectStore('counters', { keyPath: 'id' });
        const entries = database.createObjectStore('counterEntries', { keyPath: 'id' });
        entries.createIndex('by-counter', 'counterId');
        entries.createIndex('by-date', 'date');
        database.createObjectStore('counterDays', { keyPath: 'date' });
      }
    },
  });
  return dbPromise;
}

/** Bumped after every write so views can reload their data. */
export const mealsVersion = signal(0);

function changed() {
  mealsVersion.value++;
}

export function sortMeals(meals: Meal[]): Meal[] {
  return meals.sort(
    (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.createdAt.localeCompare(b.createdAt),
  );
}

export async function mealsForDate(date: string): Promise<Meal[]> {
  return sortMeals(await (await db()).getAllFromIndex('meals', 'by-date', date));
}

/** Meals from `from` to `to`, both inclusive. */
export async function mealsInRange(from: string, to: string): Promise<Meal[]> {
  return sortMeals(await (await db()).getAllFromIndex('meals', 'by-date', IDBKeyRange.bound(from, to)));
}

/** Date of the oldest meal, or null without meals. */
export async function firstMealDate(): Promise<string | null> {
  const cursor = await (await db()).transaction('meals').store.index('by-date').openKeyCursor();
  return cursor ? (cursor.key as string) : null;
}

export async function allMeals(): Promise<Meal[]> {
  return sortMeals(await (await db()).getAll('meals'));
}

export async function getMeal(id: string): Promise<Meal | undefined> {
  return (await db()).get('meals', id);
}

export async function saveMeal(meal: Meal): Promise<void> {
  await (await db()).put('meals', meal);
  changed();
}

/** Adds or replaces meals by id in a single transaction. */
export async function saveMeals(meals: readonly Meal[]): Promise<void> {
  const tx = (await db()).transaction('meals', 'readwrite');
  await Promise.all([...meals.map((m) => tx.store.put(m)), tx.done]);
  changed();
}

export async function deleteMeal(id: string): Promise<void> {
  await (await db()).delete('meals', id);
  changed();
}

export async function clearMeals(): Promise<void> {
  await (await db()).clear('meals');
  changed();
}

/** Test helper: closes the connection so the next call opens a fresh one. */
export async function closeDb(): Promise<void> {
  if (dbPromise) (await dbPromise).close();
  dbPromise = null;
}

/** Asks the browser not to evict our data. Safe to call many times. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/** Bumped after every weight or activity write. */
export const bodyVersion = signal(0);

function bodyChanged() {
  bodyVersion.value++;
}

const byDate = <T extends { date: string }>(list: T[]): T[] => list.sort((a, b) => a.date.localeCompare(b.date));

export async function allWeights(): Promise<WeightEntry[]> {
  return byDate(await (await db()).getAll('weights'));
}

export async function saveWeight(entry: WeightEntry): Promise<void> {
  await (await db()).put('weights', entry);
  bodyChanged();
}

export async function deleteWeight(date: string): Promise<void> {
  await (await db()).delete('weights', date);
  bodyChanged();
}

export async function allActivity(): Promise<ActivityEntry[]> {
  return byDate(await (await db()).getAll('activity'));
}

export async function activityInRange(from: string, to: string): Promise<ActivityEntry[]> {
  return byDate(await (await db()).getAll('activity', IDBKeyRange.bound(from, to)));
}

export async function getActivity(date: string): Promise<ActivityEntry | undefined> {
  return (await db()).get('activity', date);
}

export async function saveActivity(entry: ActivityEntry): Promise<void> {
  await (await db()).put('activity', entry);
  bodyChanged();
}

export async function deleteActivity(date: string): Promise<void> {
  await (await db()).delete('activity', date);
  bodyChanged();
}

/** Adds or replaces weigh-ins and activity days in a single transaction. */
export async function saveBodyData(weights: readonly WeightEntry[], activity: readonly ActivityEntry[]): Promise<void> {
  const tx = (await db()).transaction(['weights', 'activity'], 'readwrite');
  await Promise.all([
    ...weights.map((w) => tx.objectStore('weights').put(w)),
    ...activity.map((a) => tx.objectStore('activity').put(a)),
    tx.done,
  ]);
  bodyChanged();
}

/** Bumped after every change to the saved day goals. */
export const goalsVersion = signal(0);

export async function allDayGoals(): Promise<DayGoal[]> {
  return byDate(await (await db()).getAll('dayGoals'));
}

/** Adds day goals that are not saved yet; a saved day keeps its goal. */
export async function addDayGoals(goals: readonly DayGoal[]): Promise<number> {
  if (goals.length === 0) return 0;
  const tx = (await db()).transaction('dayGoals', 'readwrite');
  let added = 0;
  for (const g of goals) {
    if (await tx.store.getKey(g.date)) continue;
    await tx.store.put(g);
    added++;
  }
  await tx.done;
  if (added) goalsVersion.value++;
  return added;
}

/** Adds or replaces day goals (used by backup import). */
export async function saveDayGoals(goals: readonly DayGoal[]): Promise<void> {
  const tx = (await db()).transaction('dayGoals', 'readwrite');
  await Promise.all([...goals.map((g) => tx.store.put(g)), tx.done]);
  goalsVersion.value++;
}

/** Bumped after every change to "Moje produkty". */
export const productsVersion = signal(0);

export async function allProducts(): Promise<Product[]> {
  return (await (await db()).getAll('products')).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
}

export async function saveProducts(products: readonly Product[]): Promise<void> {
  const tx = (await db()).transaction('products', 'readwrite');
  await Promise.all([...products.map((p) => tx.store.put(p)), tx.done]);
  productsVersion.value++;
}

export async function deleteProduct(id: string): Promise<void> {
  await (await db()).delete('products', id);
  productsVersion.value++;
}

/** Bumped after every change to counters, their entries or day notes. */
export const countersVersion = signal(0);

export interface CounterData {
  counters: Counter[];
  entries: CounterEntry[];
  days: CounterDay[];
}

export async function allCounterData(): Promise<CounterData> {
  const d = await db();
  const [counters, entries, days] = await Promise.all([d.getAll('counters'), d.getAll('counterEntries'), d.getAll('counterDays')]);
  return {
    counters: counters.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
    entries: byDate(entries),
    days: byDate(days),
  };
}

/** Adds or replaces counters, entries and day notes in one transaction. */
export async function saveCounterData(data: Partial<CounterData>): Promise<void> {
  const tx = (await db()).transaction(['counters', 'counterEntries', 'counterDays'], 'readwrite');
  await Promise.all([
    ...(data.counters ?? []).map((c) => tx.objectStore('counters').put(c)),
    ...(data.entries ?? []).map((e) => tx.objectStore('counterEntries').put(e)),
    ...(data.days ?? []).map((n) => tx.objectStore('counterDays').put(n)),
    tx.done,
  ]);
  countersVersion.value++;
}

export async function deleteCounterDay(date: string): Promise<void> {
  await (await db()).delete('counterDays', date);
  countersVersion.value++;
}

export async function deleteCounterEntries(ids: readonly string[]): Promise<void> {
  const tx = (await db()).transaction('counterEntries', 'readwrite');
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
  countersVersion.value++;
}

/** Removes a counter with all its entries. */
export async function deleteCounter(id: string): Promise<void> {
  const tx = (await db()).transaction(['counters', 'counterEntries'], 'readwrite');
  const keys = await tx.objectStore('counterEntries').index('by-counter').getAllKeys(id);
  await Promise.all([tx.objectStore('counters').delete(id), ...keys.map((k) => tx.objectStore('counterEntries').delete(k)), tx.done]);
  countersVersion.value++;
}

const DATA_STORES = ['meals', 'weights', 'activity', 'dayGoals', 'products', 'counters', 'counterEntries', 'counterDays'] as const;

/** Removes meals, weigh-ins, activity, day goals, products and counters. Settings, profile and plan stay. */
export async function clearAllData(): Promise<void> {
  const tx = (await db()).transaction([...DATA_STORES], 'readwrite');
  await Promise.all([...DATA_STORES.map((s) => tx.objectStore(s).clear()), tx.done]);
  changed();
  bodyChanged();
  goalsVersion.value++;
  productsVersion.value++;
  countersVersion.value++;
}
