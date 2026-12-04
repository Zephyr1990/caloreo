import { formatNumber, sumItems } from '../lib/nutrition';
import { hrefs } from '../lib/router';
import { mealTypeLabel, type Meal } from '../lib/types';
import { Icon } from './Icon';

export function mealTitle(meal: Pick<Meal, 'name' | 'items' | 'type'>): string {
  if (meal.name.trim()) return meal.name.trim();
  const names = meal.items.map((i) => i.name.trim()).filter(Boolean);
  return names.length ? names.join(', ') : mealTypeLabel(meal.type);
}

/** A meal in a day's list. `onEatToday` adds a "Zjedz dziś" button (on past days). */
export function MealRow({ meal, onEatToday }: { meal: Meal; onEatToday?: () => void }) {
  const kcal = sumItems(meal.items).kcal;
  const row = (
    <a class="meal-row" href={hrefs.meal(meal.id)} style={onEatToday ? { flex: 1, minWidth: 0 } : undefined}>
      <span class="thumb">
        {meal.thumbnail ? (
          <img src={meal.thumbnail} alt="" />
        ) : (
          <Icon name={meal.source === 'ai' ? 'mic' : meal.source === 'frequent' ? 'repeat' : 'pencil'} size={20} />
        )}
      </span>
      <span class="meal-main">
        <span class="meal-name">{mealTitle(meal)}</span>
        <span class="meal-meta">
          {mealTypeLabel(meal.type)} · {meal.time}
          {meal.source === 'frequent' && ' · z podpowiedzi'}
        </span>
      </span>
      <span class="kcal-col">
        <strong>{formatNumber(kcal)}</strong>
        <span>kcal</span>
      </span>
    </a>
  );
  if (!onEatToday) return row;
  return (
    <div class="meal-row-wrap">
      {row}
      <button type="button" class="eat-today" aria-label={`Zjedz dziś: ${mealTitle(meal)}`} onClick={onEatToday}>
        <Icon name="repeat" size={18} />
        Zjedz dziś
      </button>
    </div>
  );
}
