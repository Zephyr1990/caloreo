import { addDays, parseDateKey } from './dates';
import { newId } from './id';
import { sumItems } from './nutrition';
import type { FoodItem, Meal, MealType } from './types';

/*
 * Frequent foods and meals, worked out on the phone from the user's own history.
 * Pure functions so they can be unit tested.
 */

/** History used for suggestions, in days (today included). */
export const FREQUENT_WINDOW_DAYS = 60;
/** A food or meal must appear at least this many times in the window. */
export const FREQUENT_MIN_COUNT = 3;
/** An occurrence's weight halves every this many days. */
export const HALF_LIFE_DAYS = 14;
/** Occurrences this close to the current time of day (or of the chosen meal type) count double. */
export const NEAR_MINUTES = 120;
/** Names sent to the AI so it can reuse them. */
export const MAX_NAME_HINTS = 30;
export const NAME_HINT_MIN_COUNT = 2;

/** Same food = same name after lower-casing and dropping punctuation and extra spaces. */
export function normalizeName(name: string): string {
  return name
    .toLocaleLowerCase('pl')
    .replace(/[.,;:!?"'„”“()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Two meals are versions of one another when this share of their foods is the same (Jaccard). */
export const VERSION_SIMILARITY = 0.6;
/** Versions offered for one suggestion. */
export const MAX_VERSIONS = 3;

/** Name used to compare foods: like normalizeName, without anything in brackets ("(2 kromki)"). */
export function baseName(name: string): string {
  return normalizeName(name.replace(/\([^)]*\)/g, ' '));
}

/** One way a suggested meal was eaten, e.g. with brie or with camembert. */
export interface SuggestionVersion {
  /** "meal:<name>|<name>…" or "item:<name>" for this exact set of foods. */
  key: string;
  /** Items as eaten the last time this version was eaten. */
  items: FoodItem[];
  kcal: number;
  count: number;
  lastDate: string;
  /** "Ostatnia", "z: Ser camembert" or "bez: Masło", compared with the latest version. */
  label: string;
}

export interface Suggestion {
  /** Stable id, also used for hiding: "item:<name>" or "meal:<name>|<name>…". */
  key: string;
  /** item: a food eaten on its own (e.g. Cappuccino). meal: two or more foods eaten together. */
  kind: 'item' | 'meal';
  title: string;
  /** Items as eaten last time (the latest version). */
  items: FoodItem[];
  kcal: number;
  /** Ways the meal was eaten, latest first. One for most foods. */
  versions: SuggestionVersion[];
  /** Occurrences in the window, all versions together. */
  count: number;
  /** Median time of day, HH:MM, rounded to 15 minutes. */
  usualTime: string;
  score: number;
  /** Occurrences at this time of day or at this meal type. */
  nearCount: number;
  /** Already eaten on the day the suggestions are for. */
  eatenToday: boolean;
  lastDate: string;
}

/** What "at this time" means: the current time of day, or a chosen meal type. */
export type SuggestionContext = { time: string } | { type: MealType } | null;

export interface SuggestOptions {
  /** Day the suggestions are for (YYYY-MM-DD). */
  today: string;
  context: SuggestionContext;
  hidden?: readonly string[];
  /** Keep hidden suggestions (marked by the caller) instead of dropping them. */
  includeHidden?: boolean;
  /** Only foods eaten at least once in the context ("usually at this time"). */
  contextOnly?: boolean;
  limit?: number;
}

interface Occurrence {
  meal: Meal;
  /** Items behind this occurrence: one item, or the whole meal. */
  items: FoodItem[];
}

function minutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function circularGap(a: number, b: number): number {
  const d = Math.abs(a - b) % 1440;
  return Math.min(d, 1440 - d);
}

function ageInDays(date: string, today: string): number {
  return Math.max(0, Math.round((parseDateKey(today).getTime() - parseDateKey(date).getTime()) / 86_400_000));
}

function isNear(meal: Meal, context: SuggestionContext): boolean {
  if (!context) return false;
  if ('type' in context) return meal.type === context.type;
  return circularGap(minutes(meal.time), minutes(context.time)) <= NEAR_MINUTES;
}

function medianTime(times: number[]): string {
  const sorted = [...times].sort((a, b) => a - b);
  const mid = sorted[Math.floor((sorted.length - 1) / 2)];
  const rounded = (Math.round(mid / 15) * 15) % 1440;
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}

function byNewest(a: Meal, b: Meal): number {
  return a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date);
}

function inWindow(meals: readonly Meal[], today: string): Meal[] {
  const from = addDays(today, -(FREQUENT_WINDOW_DAYS - 1));
  return [...meals].filter((m) => m.date >= from && m.date <= today).sort(byNewest);
}

/** Groups the window's meals by food, counting foods inside bigger meals too (for name hints). */
function groupItems(meals: readonly Meal[], today: string): Map<string, Occurrence[]> {
  const groups = new Map<string, Occurrence[]>();
  for (const meal of inWindow(meals, today)) {
    const seen = new Set<string>();
    for (const item of meal.items) {
      const name = normalizeName(item.name);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      groups.set(name, [...(groups.get(name) ?? []), { meal, items: [item] }]);
    }
  }
  return groups;
}

function jaccard(a: readonly string[], b: readonly string[]): number {
  const set = new Set(a);
  const common = b.filter((x) => set.has(x)).length;
  return common / (a.length + b.length - common);
}

interface Variant {
  names: string[];
  key: string;
  meals: Meal[];
}

interface Cluster {
  leader: Variant;
  variants: Variant[];
}

/**
 * Whole meals as eaten: each meal is one occurrence of its set of foods (names compared without
 * portions in brackets). Sets that share most foods become versions of one suggestion; a food
 * eaten on its own is a suggestion by itself. Foods inside bigger meals are not suggested alone.
 */
function clusterMeals(meals: readonly Meal[], today: string): Cluster[] {
  const variants = new Map<string, Variant>();
  for (const meal of inWindow(meals, today)) {
    const names = [...new Set(meal.items.map((i) => baseName(i.name)).filter(Boolean))].sort();
    if (names.length === 0) continue;
    const key = names.length === 1 ? `item:${names[0]}` : `meal:${names.join('|')}`;
    const v = variants.get(key) ?? { names, key, meals: [] };
    v.meals.push(meal);
    variants.set(key, v);
  }
  const ordered = [...variants.values()].sort(
    (a, b) => b.meals.length - a.meals.length || byNewest(b.meals[b.meals.length - 1], a.meals[a.meals.length - 1]),
  );
  const clusters: Cluster[] = [];
  for (const v of ordered) {
    const home =
      v.names.length > 1
        ? clusters.find((c) => c.leader.names.length > 1 && jaccard(c.leader.names, v.names) >= VERSION_SIMILARITY - 1e-9)
        : undefined;
    if (home) home.variants.push(v);
    else clusters.push({ leader: v, variants: [v] });
  }
  return clusters;
}

function namedItems(meal: Meal): FoodItem[] {
  return meal.items.filter((i) => i.name.trim()).map((i) => ({ ...i }));
}

function versionLabel(v: Variant, latest: Variant, latestItems: FoodItem[], items: FoodItem[]): string {
  if (v === latest) return 'Ostatnia';
  const inLatest = new Set(latest.names);
  const added = items.filter((i) => !inLatest.has(baseName(i.name))).map((i) => i.name.trim());
  if (added.length) return `z: ${added.join(', ')}`;
  const inThis = new Set(v.names);
  const missing = latestItems.filter((i) => !inThis.has(baseName(i.name))).map((i) => i.name.trim());
  return missing.length ? `bez: ${missing.join(', ')}` : 'Wcześniejsza';
}

/**
 * Suggestions ranked for the context: not yet eaten that day first, then foods eaten in the
 * context, then whole meals before single foods, then by score.
 */
export function frequentSuggestions(meals: readonly Meal[], opts: SuggestOptions): Suggestion[] {
  const hidden = new Set(opts.hidden ?? []);
  const out: Suggestion[] = [];
  for (const c of clusterMeals(meals, opts.today)) {
    const all = c.variants.flatMap((v) => v.meals).sort(byNewest);
    if (all.length < FREQUENT_MIN_COUNT) continue;
    const isHidden = c.variants.some((v) => hidden.has(v.key));
    if (isHidden && !opts.includeHidden) continue;
    let score = 0;
    let nearCount = 0;
    for (const m of all) {
      const weight = 0.5 ** (ageInDays(m.date, opts.today) / HALF_LIFE_DAYS);
      const near = isNear(m, opts.context);
      if (near) nearCount++;
      score += near ? 2 * weight : weight;
    }
    if (opts.contextOnly && opts.context && nearCount === 0) continue;
    const lastMeal = all[all.length - 1];
    const byLast = [...c.variants].sort((a, b) => byNewest(b.meals[b.meals.length - 1], a.meals[a.meals.length - 1]));
    const latest = byLast[0];
    const latestItems = namedItems(lastMeal);
    const versions = byLast.slice(0, MAX_VERSIONS).map((v): SuggestionVersion => {
      const last = v.meals[v.meals.length - 1];
      const items = namedItems(last);
      return {
        key: v.key,
        items,
        kcal: sumItems(items).kcal,
        count: v.meals.length,
        lastDate: last.date,
        label: versionLabel(v, latest, latestItems, items),
      };
    });
    const kind = c.leader.names.length > 1 ? 'meal' : 'item';
    out.push({
      key: c.leader.key,
      kind,
      title: kind === 'meal' ? lastMeal.name.trim() || latestItems.map((i) => i.name.trim()).join(', ') : latestItems[0].name.trim(),
      items: versions[0].items,
      kcal: versions[0].kcal,
      versions,
      count: all.length,
      usualTime: medianTime(all.map((m) => minutes(m.time))),
      score,
      nearCount,
      eatenToday: all.some((m) => m.date === opts.today),
      lastDate: lastMeal.date,
    });
  }
  out.sort(
    (a, b) =>
      Number(a.eatenToday) - Number(b.eatenToday) ||
      Number(b.nearCount > 0) - Number(a.nearCount > 0) ||
      Number(b.kind === 'meal') - Number(a.kind === 'meal') ||
      b.score - a.score ||
      b.count - a.count ||
      a.title.localeCompare(b.title, 'pl'),
  );
  return opts.limit === undefined ? out : out.slice(0, opts.limit);
}

/**
 * Food names the user already has, most frequent first, for the AI to reuse so the
 * same food keeps one name.
 */
export function frequentNames(meals: readonly Meal[], today: string, max: number = MAX_NAME_HINTS): string[] {
  const out: { name: string; count: number; last: string }[] = [];
  for (const [key, occ] of groupItems(meals, today)) {
    if (occ.length < NAME_HINT_MIN_COUNT) continue;
    const last = occ[occ.length - 1];
    out.push({ name: last.items[0].name.trim(), count: occ.length, last: `${last.meal.date} ${last.meal.time} ${key}` });
  }
  out.sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
  return out.slice(0, max).map((n) => n.name);
}

/** Fresh copies of a suggestion's items, ready for a new meal. */
export function suggestionItems(s: Pick<Suggestion, 'items'>): FoodItem[] {
  return s.items.map((i) => ({ ...i, id: newId() }));
}
