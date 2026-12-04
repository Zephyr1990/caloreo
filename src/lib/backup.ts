import { z } from 'zod';
import { body, parseBody, updateBody, type BodySettings } from './body';
import {
  allActivity,
  allCounterData,
  allDayGoals,
  allMeals,
  allProducts,
  allWeights,
  saveBodyData,
  saveCounterData,
  saveDayGoals,
  saveMeals,
  saveProducts,
} from './db';
import { todayKey } from './dates';
import { MODELS, settings, updateSettings, type ModelId } from './settings';
import type { ActivityEntry, Counter, CounterDay, CounterEntry, DayGoal, Meal, Product, WeightEntry } from './types';

/**
 * 1: meals and settings. 2: also weigh-ins, activity, profile and weight plan.
 * 3: meals added from frequent suggestions and the hidden suggestions.
 * 4: day goals, "Moje produkty" and counters (with their daily entries and day notes).
 */
export const BACKUP_VERSION = 4;

const ItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  portion: z.string(),
  grams: z.number(),
  kcal: z.number(),
  protein: z.number(),
  fat: z.number(),
  carbs: z.number(),
});

const MealSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['breakfast', 'second_breakfast', 'lunch', 'afternoon_snack', 'dinner', 'snack']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  description: z.string(),
  items: z.array(ItemSchema),
  notes: z.string(),
  confidence: z.enum(['low', 'medium', 'high']).nullable(),
  source: z.enum(['ai', 'manual', 'frequent']),
  model: z.string().nullable(),
  thumbnail: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const WeightSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kg: z.number(),
  updatedAt: z.string(),
});

const ActivitySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  activeKcal: z.number().nullable(),
  steps: z.number().nullable(),
  updatedAt: z.string(),
});

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const DayGoalSchema = z.object({
  date: DATE,
  kcal: z.number(),
  source: z.enum(['plan', 'manual']),
  savedAt: z.string(),
});

const ProductSchema = z.object({
  id: z.string(),
  name: z.string(),
  portion: z.string(),
  grams: z.number().nullable(),
  kcal: z.number().nullable(),
  updatedAt: z.string(),
});

const CounterSchema = z.object({
  id: z.string(),
  name: z.string(),
  unit: z.string(),
  color: z.string(),
  order: z.number(),
  limit: z
    .object({ kind: z.enum(['max', 'min']), amount: z.number(), period: z.enum(['day', 'week', 'month']) })
    .nullable(),
  start: z.object({ value: z.number(), date: DATE }).nullable(),
  since: DATE,
  archived: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const CounterEntrySchema = z.object({
  id: z.string(),
  counterId: z.string(),
  date: DATE,
  value: z.number(),
  taps: z.array(z.string()),
  source: z.enum(['entry', 'tap', 'import']),
  updatedAt: z.string(),
});

const CounterDaySchema = z.object({ date: DATE, note: z.string(), updatedAt: z.string() });

const BackupSchema = z.object({
  app: z.literal('caloreo'),
  version: z.number(),
  exportedAt: z.string(),
  settings: z
    .object({
      model: z.string().optional(),
      dailyGoal: z.number().optional(),
      hiddenFrequent: z.array(z.string()).optional(),
    })
    .optional(),
  meals: z.array(MealSchema),
  weights: z.array(WeightSchema).optional(),
  activity: z.array(ActivitySchema).optional(),
  body: z.unknown().optional(),
  dayGoals: z.array(DayGoalSchema).optional(),
  products: z.array(ProductSchema).optional(),
  counters: z.array(CounterSchema).optional(),
  counterEntries: z.array(CounterEntrySchema).optional(),
  counterDays: z.array(CounterDaySchema).optional(),
});

export interface Backup {
  meals: Meal[];
  weights: WeightEntry[];
  activity: ActivityEntry[];
  /** null for version 1 backups, which had no profile or plan. */
  body: BodySettings | null;
  settings: { model?: ModelId; dailyGoal?: number; hiddenFrequent?: string[] };
  dayGoals: DayGoal[];
  products: Product[];
  counters: Counter[];
  counterEntries: CounterEntry[];
  counterDays: CounterDay[];
}

export interface BackupData {
  meals: readonly Meal[];
  weights?: readonly WeightEntry[];
  activity?: readonly ActivityEntry[];
  body?: BodySettings;
  dayGoals?: readonly DayGoal[];
  products?: readonly Product[];
  counters?: readonly Counter[];
  counterEntries?: readonly CounterEntry[];
  counterDays?: readonly CounterDay[];
}

export class BackupError extends Error {}

/** The API key is never part of a backup. */
export function buildBackup(
  data: BackupData,
  s: { model: string; dailyGoal: number; hiddenFrequent?: readonly string[] },
  now = new Date(),
): string {
  return JSON.stringify(
    {
      app: 'caloreo',
      version: BACKUP_VERSION,
      exportedAt: now.toISOString(),
      settings: { model: s.model, dailyGoal: s.dailyGoal, hiddenFrequent: s.hiddenFrequent ?? [] },
      meals: data.meals,
      weights: data.weights ?? [],
      activity: data.activity ?? [],
      body: data.body ?? null,
      dayGoals: data.dayGoals ?? [],
      products: data.products ?? [],
      counters: data.counters ?? [],
      counterEntries: data.counterEntries ?? [],
      counterDays: data.counterDays ?? [],
    },
    null,
    1,
  );
}

export function parseBackup(text: string): Backup {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new BackupError('To nie jest plik kopii Caloreo (niepoprawny JSON).');
  }
  const result = BackupSchema.safeParse(json);
  if (!result.success) {
    throw new BackupError('To nie jest plik kopii Caloreo albo plik jest uszkodzony.');
  }
  if (result.data.version > BACKUP_VERSION) {
    throw new BackupError('Ta kopia pochodzi z nowszej wersji aplikacji. Zaktualizuj aplikację.');
  }
  const s = result.data.settings ?? {};
  return {
    meals: result.data.meals,
    weights: result.data.weights ?? [],
    activity: result.data.activity ?? [],
    body: result.data.body ? parseBody(result.data.body) : null,
    settings: {
      model: MODELS.some((m) => m.id === s.model) ? (s.model as ModelId) : undefined,
      dailyGoal: s.dailyGoal,
      hiddenFrequent: s.hiddenFrequent,
    },
    dayGoals: result.data.dayGoals ?? [],
    products: result.data.products ?? [],
    counters: result.data.counters ?? [],
    counterEntries: result.data.counterEntries ?? [],
    counterDays: result.data.counterDays ?? [],
  };
}

export function backupFileName(date: string = todayKey()): string {
  return `caloreo-kopia-${date}.json`;
}

/** Saves a backup file. On iPhone this opens the share sheet ("Zachowaj w Plikach"). */
export async function exportBackup(): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const [meals, weights, activity, dayGoals, products, counterData] = await Promise.all([
    allMeals(),
    allWeights(),
    allActivity(),
    allDayGoals(),
    allProducts(),
    allCounterData(),
  ]);
  const text = buildBackup(
    {
      meals,
      weights,
      activity,
      body: body.value,
      dayGoals,
      products,
      counters: counterData.counters,
      counterEntries: counterData.entries,
      counterDays: counterData.days,
    },
    settings.value,
  );
  const name = backupFileName();
  const file = new File([text], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Kopia Caloreo' });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Fall back to a download below.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

export interface ImportSummary {
  meals: number;
  counters: number;
  counterEntries: number;
  products: number;
}

/** "posiłki: 3, liczniki: 6 (2 022 dni)" */
export function importSummaryText(s: ImportSummary): string {
  const parts = [`posiłki: ${s.meals}`];
  if (s.counters) parts.push(`liczniki: ${s.counters} (wpisy: ${s.counterEntries})`);
  if (s.products) parts.push(`moje produkty: ${s.products}`);
  return `Zaimportowano ${parts.join(', ')}.`;
}

/**
 * Adds everything from a backup; records with the same id (or date) are replaced, nothing is removed.
 * A file with only counters therefore leaves meals and weight alone.
 */
export async function importBackup(file: Blob): Promise<ImportSummary> {
  const backup = parseBackup(await file.text());
  await saveMeals(backup.meals);
  await saveBodyData(backup.weights, backup.activity);
  if (backup.dayGoals.length) await saveDayGoals(backup.dayGoals);
  if (backup.products.length) await saveProducts(backup.products);
  if (backup.counters.length || backup.counterEntries.length || backup.counterDays.length) {
    await saveCounterData({ counters: backup.counters, entries: backup.counterEntries, days: backup.counterDays });
  }
  if (backup.body) updateBody(backup.body);
  const patch: Parameters<typeof updateSettings>[0] = {};
  if (backup.settings.model) patch.model = backup.settings.model;
  if (backup.settings.dailyGoal) patch.dailyGoal = backup.settings.dailyGoal;
  if (backup.settings.hiddenFrequent?.length) {
    patch.hiddenFrequent = [...settings.value.hiddenFrequent, ...backup.settings.hiddenFrequent];
  }
  updateSettings(patch);
  return {
    meals: backup.meals.length,
    counters: backup.counters.length,
    counterEntries: backup.counterEntries.length,
    products: backup.products.length,
  };
}
