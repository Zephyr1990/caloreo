import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_BODY, type BodySettings } from '../src/lib/body';
import { computeDayGoal, goalOn, missingDayGoals, saveFinishedDayGoals } from '../src/lib/dayGoals';
import { allDayGoals, clearAllData, closeDb, saveMeal, saveWeight } from '../src/lib/db';
import type { Meal } from '../src/lib/types';

const PLAN_BODY: BodySettings = {
  profile: { sex: 'male', birthYear: 1990, heightCm: 183, activity: 'high' },
  plan: { startDate: '2026-11-01', startWeight: 84, targetWeight: 80, targetDate: '2027-01-10', acceptedUnsafe: false, createdAt: '' },
  goalSource: 'plan',
};

function meal(date: string): Meal {
  return {
    id: `m-${date}`, name: 'Obiad', type: 'lunch', date, time: '13:00', description: '', items: [], notes: '',
    confidence: null, source: 'manual', model: null, thumbnail: null, createdAt: '', updatedAt: '',
  };
}

afterEach(async () => {
  await clearAllData();
  await closeDb();
});

describe('day goals', () => {
  it('uses the manual goal without a plan and the plan as it was on that day with one', () => {
    const none = { body: DEFAULT_BODY, dailyGoal: 2100, weights: [], activity: [] };
    expect(computeDayGoal('2026-11-10', none)).toEqual({ kcal: 2100, source: 'manual' });
    const weights = [
      { date: '2026-11-01', kg: 84, updatedAt: '' },
      { date: '2026-11-20', kg: 83, updatedAt: '' },
    ];
    const s = { body: PLAN_BODY, dailyGoal: 2100, weights, activity: [] };
    const early = computeDayGoal('2026-11-10', s);
    const later = computeDayGoal('2026-11-25', s);
    expect(early.source).toBe('plan');
    // A weigh-in after 10.11 does not change that day's goal.
    expect(computeDayGoal('2026-11-10', { ...s, weights: weights.slice(0, 1) })).toEqual(early);
    expect(later.kcal).not.toBe(early.kcal);
  });

  it('fills only the days that are not saved yet', () => {
    const s = { body: DEFAULT_BODY, dailyGoal: 2000, weights: [], activity: [] };
    const out = missingDayGoals('2026-12-01', '2026-12-03', new Set(['2026-12-02']), s, 'x');
    expect(out.map((g) => g.date)).toEqual(['2026-12-01', '2026-12-03']);
  });

  it('keeps saved goals for finished days when the settings change, and follows them today', async () => {
    await saveMeal(meal('2026-12-01'));
    await saveWeight({ date: '2026-11-01', kg: 84, updatedAt: '' });
    expect(await saveFinishedDayGoals('2026-12-04', DEFAULT_BODY, 2200)).toBe(3);
    // A second call with a new goal adds nothing: saved days stay as they were.
    expect(await saveFinishedDayGoals('2026-12-04', PLAN_BODY, 1800)).toBe(0);
    const saved = new Map((await allDayGoals()).map((g) => [g.date, g]));
    expect([...saved.keys()]).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    const now = { body: DEFAULT_BODY, dailyGoal: 1800, weights: [], activity: [] };
    expect(goalOn('2026-12-02', saved, now, '2026-12-04')).toBe(2200);
    expect(goalOn('2026-12-04', saved, now, '2026-12-04')).toBe(1800);
  });
});
