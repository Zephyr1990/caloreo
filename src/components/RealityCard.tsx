import { useState } from 'preact/hooks';
import { body, updateBody } from '../lib/body';
import { addDays, shortDate } from '../lib/dates';
import { saveWeight } from '../lib/db';
import { formatKg, formatNumber } from '../lib/nutrition';
import { saveGoalsBeforeChange } from '../lib/usePlan';
import type { PlanStatus, RealityCheck, RealityOption } from '../lib/weightPlan';
import { parseNumber } from './NumberField';
import { Icon } from './Icon';

/** "31.12.2026" */
function fullDate(key: string): string {
  const [y, m, d] = key.split('-');
  return `${Number(d)}.${m}.${y}`;
}

function optionTitle(o: RealityOption): string {
  if (o.id === 'later') return `Przesuń datę na ${fullDate(o.targetDate)}`;
  if (o.id === 'smaller') return `Zmień cel na ${formatKg(o.targetWeight)} kg do ${shortDate(o.targetDate)}`;
  return 'Zostaw plan';
}

function optionDetail(o: RealityOption): string {
  const kind = o.dailyDelta >= 0 ? 'Deficyt' : 'Nadwyżka';
  if (o.id === 'keep') return `Cel ${formatNumber(o.dailyTarget)} kcal dziennie i będzie dalej spadał, w granicach bezpieczeństwa.`;
  return `${kind} ${formatNumber(Math.abs(o.dailyDelta))} kcal, cel ok. ${formatNumber(o.dailyTarget)} kcal dziennie.`;
}

/** "Plan przestaje być realny": shown on the weight screen when the thresholds in REALITY are crossed. */
export function RealityCard({ check, status, today }: { check: RealityCheck; status: PlanStatus; today: string }) {
  const [choice, setChoice] = useState<RealityOption['id']>(check.options[0]?.id ?? 'keep');
  const [weight, setWeight] = useState('');
  const [done, setDone] = useState(false);
  const kg = parseNumber(weight);
  const validKg = kg !== null && kg >= 30 && kg <= 300;
  const p = status.plan;

  const saveWeighIn = async () => {
    if (!validKg) return;
    await saveWeight({ date: today, kg: Math.round(kg * 10) / 10, updatedAt: new Date().toISOString() });
    setWeight('');
  };

  const apply = async () => {
    const o = check.options.find((x) => x.id === choice);
    if (!o) return;
    // Earlier days keep their goals: save them with the plan as it is now, before changing it.
    await saveGoalsBeforeChange(today);
    const until = addDays(today, 7);
    if (o.id === 'keep') updateBody({ realityDismissedUntil: until });
    else updateBody({ plan: { ...p, targetWeight: o.targetWeight, targetDate: o.targetDate, acceptedUnsafe: false }, realityDismissedUntil: until });
    setDone(true);
  };

  if (done) return null;
  const why: string[] = [];
  if (check.reasons.includes('over') && check.avgEaten !== null && check.avgGoal !== null) {
    why.push(
      `Przez ostatnie dni (${check.loggedDays} z wpisami) jadłeś średnio ${formatNumber(check.avgEaten)} kcal przy celu ok. ${formatNumber(check.avgGoal)}.`,
    );
  }
  if (check.reasons.includes('growth') || check.reasons.includes('clamped')) {
    const kind = check.neededDelta >= 0 ? 'deficyt' : 'nadwyżkę';
    why.push(
      `Żeby zdążyć na ${shortDate(p.targetDate)}, potrzebujesz teraz ${formatNumber(Math.abs(check.neededDelta))} kcal dziennie na ${kind}, a na starcie planu było ${formatNumber(Math.abs(check.startDelta))}.`,
    );
  }
  if (check.reasons.includes('clamped')) why.push(`Cel trzymam w bezpiecznych progach, więc w tym tempie nie zdążysz.`);
  const onlyWeigh = check.reasons.length === 0;

  return (
    <section class="card reality" aria-labelledby="reality-title">
      <div class="row" style={{ gap: '10px', alignItems: 'flex-start' }}>
        <span style={{ color: 'var(--warn)', flex: 'none', marginTop: '2px' }}>
          <Icon name="warning" size={22} />
        </span>
        <div class="stack" style={{ gap: '4px' }}>
          <h2 id="reality-title" style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>
            {onlyWeigh ? 'Zważ się, żeby plan liczył dobrze' : 'Plan przestaje być realny'}
          </h2>
          {why.length > 0 && <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.5, color: 'var(--ink-2)' }}>{why.join(' ')}</p>}
        </div>
      </div>

      {check.staleWeighIn && (
        <div class="reality-weigh">
          <label class="label" for="reality-weight">
            {onlyWeigh ? '' : 'Najpierw zważ się: '}
            {status.lastWeighDate ? `ostatni pomiar ${shortDate(status.lastWeighDate)}` : 'brak pomiaru od startu planu'}
          </label>
          <div class="row">
            <input
              id="reality-weight"
              class="input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="np. 81,4"
              value={weight}
              onInput={(e) => setWeight(e.currentTarget.value)}
              style={{ flex: 1, minWidth: 0 }}
            />
            <button type="button" class="btn btn-primary" style={{ minHeight: '48px' }} disabled={!validKg} onClick={saveWeighIn}>
              Zapisz
            </button>
          </div>
          <div class="small muted">
            Plan liczy z {formatKg(status.currentWeight)} kg.{onlyWeigh ? '' : ' Opcje poniżej przeliczą się z nową wagą.'}
          </div>
        </div>
      )}

      {check.options.length > 0 && (
        <fieldset class="stack" style={{ border: 'none', margin: 0, padding: 0, gap: '8px' }}>
          <legend class="label" style={{ padding: 0, marginBottom: '8px' }}>
            Jak dalej?
          </legend>
          {check.options.map((o, i) => (
            <label key={o.id} class="option reality-option">
              <input type="radio" name="reality" checked={choice === o.id} onChange={() => setChoice(o.id)} />
              <span class="stack" style={{ gap: '2px' }}>
                <span style={{ fontSize: '15px', fontWeight: 700 }}>
                  {optionTitle(o)}
                  {i === 0 && o.id !== 'keep' && <span class="tag" style={{ marginLeft: '6px' }}>polecane</span>}
                </span>
                <span class="small" style={{ color: 'var(--ink-secondary)', lineHeight: 1.4 }}>
                  {optionDetail(o)}
                </span>
              </span>
            </label>
          ))}
          <button type="button" class="btn btn-primary" onClick={apply}>
            Zastosuj od dziś
          </button>
          <div class="small muted" style={{ textAlign: 'center' }}>
            Wcześniejsze dni zachowują swoje cele.
          </div>
        </fieldset>
      )}
    </section>
  );
}

/** The card is hidden for a week after "Zostaw plan" or a change. */
export function realityDismissed(today: string): boolean {
  const until = body.value.realityDismissedUntil;
  return !!until && today < until;
}
