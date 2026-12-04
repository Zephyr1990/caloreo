import { useEffect, useState } from 'preact/hooks';
import { body, type BodySettings } from './body';
import { addDays, todayKey } from './dates';
import { goalOn, saveFinishedDayGoals, type GoalSources } from './dayGoals';
import { allActivity, allDayGoals, allWeights, bodyVersion, goalsVersion, mealsInRange, mealsVersion } from './db';
import { sumItems } from './nutrition';
import { settings } from './settings';
import type { ActivityEntry, DayGoal, Meal, Profile, WeightEntry } from './types';
import { dayBalance, planStatus, summarizeBalance, weightOn, type BalanceSummary, type PlanStatus } from './weightPlan';

export interface BodyData {
  weights: WeightEntry[];
  activity: ActivityEntry[];
}

/** All weigh-ins and activity days; reloads after every change. */
export function useBodyData(): BodyData | null {
  const version = bodyVersion.value;
  const [data, setData] = useState<BodyData | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([allWeights(), allActivity()]).then(([weights, activity]) => {
      if (alive) setData({ weights, activity });
    });
    return () => {
      alive = false;
    };
  }, [version]);
  return data;
}

export function statusFor(b: BodySettings, data: BodyData | null, today: string = todayKey()): PlanStatus | null {
  if (!b.profile || !b.plan || !data) return null;
  return planStatus({ profile: b.profile, plan: b.plan, weights: data.weights, activity: data.activity, today });
}

/** Saved goals of finished days, by date; reloads after every change. null while loading. */
export function useDayGoals(): Map<string, DayGoal> | null {
  const version = goalsVersion.value;
  const [goals, setGoals] = useState<Map<string, DayGoal> | null>(null);
  useEffect(() => {
    let alive = true;
    allDayGoals().then((list) => alive && setGoals(new Map(list.map((g) => [g.date, g]))));
    return () => {
      alive = false;
    };
  }, [version]);
  return goals;
}

/** Last day whose finished days were saved in this session, so it happens once a day. */
let savedThrough: string | null = null;

/**
 * Saves the goals of finished days with the settings as they are now. Call before any change to
 * the plan, the goal source or the manual goal.
 */
export function saveGoalsBeforeChange(today: string = todayKey()): Promise<number> {
  return saveFinishedDayGoals(today, body.value, settings.value.dailyGoal);
}

export interface Goal {
  /** Calorie goal of the day asked for (today by default). */
  goal: number;
  /** The day's goal is saved and stays as it is (finished days). */
  locked: boolean;
  /** Goal of any day: saved for finished days, else from the current settings. */
  goalFor: (date: string) => number;
  fromPlan: boolean;
  /** Plan status for today. */
  status: PlanStatus | null;
  data: BodyData | null;
}

/**
 * The calorie goal of a day: saved once the day is over; for today (and days not saved yet) from
 * the weight plan when it is the chosen source, else the manual value.
 */
export function useGoal(date?: string): Goal {
  const today = todayKey();
  const day = date ?? today;
  const data = useBodyData();
  const saved = useDayGoals();
  const b = body.value;
  const dailyGoal = settings.value.dailyGoal;
  const status = statusFor(b, data, today);
  const fromPlan = b.goalSource === 'plan' && status !== null;

  useEffect(() => {
    if (!data || savedThrough === today) return;
    savedThrough = today;
    void saveFinishedDayGoals(today, body.value, settings.value.dailyGoal);
  }, [data, today]);

  const sources: GoalSources = { body: b, dailyGoal, weights: data?.weights ?? [], activity: data?.activity ?? [] };
  const empty = new Map<string, DayGoal>();
  const goalFor = (d: string): number => {
    if (d === today) return fromPlan && status ? status.dailyTarget : dailyGoal;
    if (!data) return dailyGoal;
    return goalOn(d, saved ?? empty, sources, today);
  };
  return { goal: goalFor(day), locked: day < today && !!saved?.has(day), goalFor, fromPlan, status, data };
}

/** Balance of the full days with meals and Garmin data: the last 7 days and since the plan start. */
export function useBalanceSummary(
  profile: Profile | null,
  status: PlanStatus | null,
  data: BodyData | null,
  today: string = todayKey(),
): BalanceSummary | null {
  const version = mealsVersion.value;
  const weekAgo = addDays(today, -7);
  const since = status?.plan.startDate ?? weekAgo;
  const from = since < weekAgo ? since : weekAgo;
  const ready = profile !== null && status !== null;
  const [meals, setMeals] = useState<Meal[] | null>(null);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    mealsInRange(from, addDays(today, -1)).then((m) => alive && setMeals(m));
    return () => {
      alive = false;
    };
  }, [ready, from, today, version]);

  if (!profile || !status || !data || !meals) return null;
  const eatenByDate = new Map<string, number>();
  for (const m of meals) eatenByDate.set(m.date, (eatenByDate.get(m.date) ?? 0) + sumItems(m.items).kcal);
  const days = [...eatenByDate.entries()].map(([date, eaten]) =>
    dayBalance(
      profile,
      weightOn(data.weights, date, status.plan.startWeight),
      date,
      eaten,
      data.activity.find((a) => a.date === date),
    ),
  );
  return summarizeBalance(days, today, since);
}

/** Finished days of the last `days` days with what was eaten and each day's goal. null while loading. */
export function useRecentDays(
  goalFor: (date: string) => number,
  days: number,
  today: string = todayKey(),
): { date: string; eaten: number; goal: number }[] | null {
  const version = mealsVersion.value;
  const [meals, setMeals] = useState<Meal[] | null>(null);
  useEffect(() => {
    let alive = true;
    mealsInRange(addDays(today, -days), addDays(today, -1)).then((m) => alive && setMeals(m));
    return () => {
      alive = false;
    };
  }, [today, days, version]);
  if (!meals) return null;
  const eaten = new Map<string, number>();
  for (const m of meals) eaten.set(m.date, (eaten.get(m.date) ?? 0) + sumItems(m.items).kcal);
  return [...eaten.entries()].map(([date, kcal]) => ({ date, eaten: kcal, goal: goalFor(date) }));
}
