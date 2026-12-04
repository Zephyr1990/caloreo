import { describe, expect, it } from 'vitest';
import { addDays } from '../src/lib/dates';
import type { Profile, WeightPlan } from '../src/lib/types';
import { checkReality, planStartDelta, planStatus, REALITY } from '../src/lib/weightPlan';

const ME: Profile = { sex: 'male', birthYear: 1990, heightCm: 183, activity: 'high' };
const TODAY = '2026-12-04';

// 84 -> 80 kg over 70 days: 440 kcal a day at the start.
const PLAN: WeightPlan = {
  startDate: '2026-11-01',
  startWeight: 84,
  targetWeight: 80,
  targetDate: '2027-01-10',
  acceptedUnsafe: false,
  createdAt: '',
};

function status(weightNow: number, weighDate = addDays(TODAY, -1), plan: WeightPlan = PLAN) {
  return planStatus({ profile: ME, plan, weights: [{ date: weighDate, kg: weightNow, updatedAt: '' }], activity: [], today: TODAY });
}

const week = (eaten: number, goal: number, count = 7) =>
  Array.from({ length: count }, (_, i) => ({ date: addDays(TODAY, -(i + 1)), eaten, goal }));

describe('checkReality', () => {
  it('says nothing while the plan is on track and the weigh-in is fresh', () => {
    const s = status(82);
    expect(checkReality({ profile: ME, status: s, days: week(2300, 2400), today: TODAY })).toBeNull();
  });

  it('flags eating over the goals for a week and proposes a later date first', () => {
    const s = status(83.5);
    const check = checkReality({ profile: ME, status: s, days: week(2900, 2500), today: TODAY });
    expect(check?.reasons).toContain('over');
    expect(check?.avgEaten).toBe(2900);
    expect(check?.options.map((o) => o.id)).toEqual(['later', 'smaller', 'keep']);
    const later = check!.options[0];
    // Comfortable pace: 300 kcal a day (smaller than the start's 440).
    expect(later.dailyDelta).toBe(REALITY.comfortableDelta);
    expect(later.targetDate > PLAN.targetDate).toBe(true);
    expect(later.targetDate).toBe(addDays(TODAY, Math.ceil((3.5 * 7700) / 300)));
    const smaller = check!.options[1];
    expect(smaller.targetDate).toBe(PLAN.targetDate);
    expect(smaller.targetWeight).toBeGreaterThan(80);
    expect(smaller.targetWeight).toBeLessThan(83.5);
  });

  it('needs at least 5 logged days to judge eating', () => {
    const s = status(82);
    expect(checkReality({ profile: ME, status: s, days: week(3200, 2400, 4), today: TODAY })).toBeNull();
  });

  it('flags a deficit that grew past 1.5 times the starting one', () => {
    const s = status(83.6);
    expect(Math.abs(s.evaluation.dailyDelta)).toBeGreaterThan(1.5 * planStartDelta(PLAN));
    expect(checkReality({ profile: ME, status: s, days: [], today: TODAY })?.reasons).toContain('growth');
  });

  it('reports an old weigh-in without proposing changes on its own', () => {
    const s = status(82, addDays(TODAY, -8));
    const check = checkReality({ profile: ME, status: s, days: week(2300, 2400), today: TODAY });
    expect(check?.staleWeighIn).toBe(true);
    expect(check?.reasons).toEqual([]);
    expect(check?.options).toEqual([]);
  });

  it('ignores plans that are no longer running', () => {
    const s = status(79.9);
    expect(s.state).toBe('reached');
    expect(checkReality({ profile: ME, status: s, days: week(3000, 2400), today: TODAY })).toBeNull();
  });
});
