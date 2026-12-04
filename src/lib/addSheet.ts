import { signal } from '@preact/signals';
import type { FoodItem, MealDraft } from './types';

/** One way to add the food, e.g. the latest version or the one with camembert. */
export interface SheetVersion {
  label: string;
  items: FoodItem[];
}

/** What the quick add sheet shows: a frequent meal, or an earlier meal to eat again today. */
export interface SheetRequest {
  title: string;
  /** "3 razy w 60 dniach · ostatnio 19.11" */
  subtitle: string;
  versions: SheetVersion[];
  /** Kept from the source meal (e.g. description and photo of a meal eaten again). */
  base: Pick<MealDraft, 'source' | 'description' | 'notes' | 'confidence' | 'model' | 'thumbnail'>;
  /** Day to add to; today unless said otherwise. */
  date?: string;
}

export const addSheet = signal<SheetRequest | null>(null);

export function openAddSheet(req: SheetRequest): void {
  addSheet.value = req;
}

export function closeAddSheet(): void {
  addSheet.value = null;
}

/** Sheet to eat an earlier meal again today (or on `date`), keeping its description and photo. */
export function eatAgainRequest(
  meal: Pick<MealDraft, 'name' | 'items' | 'source' | 'description' | 'notes' | 'confidence' | 'model' | 'thumbnail'>,
  title: string,
  subtitle: string,
): SheetRequest {
  return {
    title,
    subtitle,
    versions: [{ label: 'Jak wtedy', items: meal.items.filter((i) => i.name.trim() || i.kcal > 0) }],
    base: {
      source: meal.source,
      description: meal.description,
      notes: meal.notes,
      confidence: meal.confidence,
      model: meal.model,
      thumbnail: meal.thumbnail,
    },
  };
}
