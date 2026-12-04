import type { BodySettings } from './body';
import { addDays } from './dates';
import { addDayGoals, allActivity, allDayGoals, allWeights, firstMealDate } from './db';
import type { ActivityEntry, DayGoal, WeightEntry } from './types';
import { planStatus } from './weightPlan';

/*
 * Each day keeps its own calorie goal. Today's goal follows the plan live; once a day is over its
 * goal is saved and later plan changes, weigh-ins or Garmin entries leave it alone.
 */

export interface GoalSources {
  body: BodySettings;
  dailyGoal: number;
  weights: readonly WeightEntry[];
  activity: readonly ActivityEntry[];
}

/**
 * The goal a day gets from the current settings: from the weight plan as it worked out on that
 * day (weigh-ins and activity known by then), else the manual goal.
 */
export function computeDayGoal(date: string, s: GoalSources): Pick<DayGoal, 'kcal' | 'source'> {
  const { profile, plan, goalSource } = s.body;
  if (goalSource === 'plan' && profile && plan) {
    const status = planStatus({ profile, plan, weights: s.weights, activity: s.activity, today: date });
    return { kcal: status.dailyTarget, source: 'plan' };
  }
  return { kcal: s.dailyGoal, source: 'manual' };
}

/** Goals for the days from `from` to `to` (inclusive) that are not in `saved`. */
export function missingDayGoals(
  from: string,
  to: string,
  saved: ReadonlySet<string>,
  s: GoalSources,
  savedAt: string = new Date().toISOString(),
): DayGoal[] {
  const out: DayGoal[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (!saved.has(d)) out.push({ date: d, ...computeDayGoal(d, s), savedAt });
  }
  return out;
}

/**
 * Saves the goals of finished days (from the first meal up to yesterday) that are not saved yet.
 * Call it before changing the plan or the manual goal: the current settings are read right away,
 * so the change only affects today and later days.
 */
export async function saveFinishedDayGoals(today: string, body: BodySettings, dailyGoal: number): Promise<number> {
  const [first, saved, weights, activity] = await Promise.all([firstMealDate(), allDayGoals(), allWeights(), allActivity()]);
  if (!first || first >= today) return 0;
  const savedDates = new Set(saved.map((g) => g.date));
  return addDayGoals(missingDayGoals(first, addDays(today, -1), savedDates, { body, dailyGoal, weights, activity }));
}

/** Goal for a day: saved for finished days, else from the current settings. */
export function goalOn(date: string, saved: ReadonlyMap<string, DayGoal>, s: GoalSources, today: string): number {
  const stored = date < today ? saved.get(date) : undefined;
  return stored ? stored.kcal : computeDayGoal(date, s).kcal;
}
