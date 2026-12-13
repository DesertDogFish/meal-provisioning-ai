import { X } from 'lucide-react';

import type { MenuDay, Trip } from '../types';
import type { TripManualItem } from '../api/tripManualItems';
import { formatAmount } from '../utils/calculations';
import { pluralize } from '../utils/pluralize';
import { useOffline } from '../hooks/useOffline';

import { Button } from './Button';
import { TripMealCard } from './TripMealCard';
import { ScreenStateView } from './ScreenStateViews';

/** k1175-rewrite: веб-меню собрано из trip-web.html (renderMenu) как есть. */
export interface TripMenuWebProps {
  menuByDays: MenuDay[];
  trip: Trip;
  manualItems: TripManualItem[];
  onDayPeopleChange: (value: string) => void;
  onSaveDayPeople: (dayId: string) => void;
  onAddMeal: (ctx: { dayId: string; dayDate: string; dayIndex: number }) => void;
  onAddDayProduct: (dayId: string, label: string) => void;
  onOpenComposition: (dayId: string, mealId: string) => void;
  onDeleteMeal: (dayId: string, mealId: string, name: string, date: string) => void;
  onDeleteManual: (id: string, name: string) => void;
}

export function TripMenuWeb({
  menuByDays, trip, manualItems, onDayPeopleChange, onSaveDayPeople,
  onAddMeal, onAddDayProduct, onOpenComposition, onDeleteMeal, onDeleteManual,
}: TripMenuWebProps) {
  // k2116: офлайн-баннер над работающим экраном.
  const { online } = useOffline();
  return (
    <div className="days">
      <ScreenStateView offline={!online} />
      {menuByDays.map((day, idx) => {
        const tripDay = trip.days?.[idx];
        if (!tripDay) return null;
        const n = idx + 1;
        const date = new Date(day.dayDate);
        const caption = `${date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}, ${date.toLocaleDateString('ru-RU', { weekday: 'short' })}`;
        const manual = manualItems.filter(mi => mi.dayId === tripDay.id);
        const step = (delta: number) => {
          const next = Math.min(20, Math.max(1, day.effectivePeople + delta));
          onDayPeopleChange(String(next));
          window.setTimeout(() => onSaveDayPeople(tripDay.id), 0);
        };
        return (
          <div className="day" key={tripDay.id} data-testid={`trip-day-${tripDay.id}`}>
            <div className="section-label day-label">
              <span>День {n} · {caption}</span>
              <span className="day-label-right">{day.meals.length} {pluralize(day.meals.length, ['блюдо', 'блюда', 'блюд'])}</span>
            </div>
            <div className="panel day-panel">
              {day.meals.map((meal, mi) => (
                <TripMealCard key={mi} meal={meal} tripMeal={tripDay.meals?.[mi] ?? null}
                  onOpenComposition={(id) => onOpenComposition(tripDay.id, id)}
                  onDelete={(id, name) => onDeleteMeal(tripDay.id, id, name, tripDay.dayDate)} />
              ))}
              {manual.map(mi => (
                <div className="meal" key={mi.id}>
                  <div className="meal-type">Продукт</div>
                  <div className="meal-name">{mi.ingredientName} — {formatAmount(mi.amount, mi.unit)}</div>
                  <span />
                  <button
                    type="button"
                    className="meal-del"
                    onClick={(e) => { e.stopPropagation(); onDeleteManual(mi.id, mi.ingredientName); }}
                    aria-label={`Удалить позицию: ${mi.ingredientName}`}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
              {day.meals.length === 0 && manual.length === 0 && (
                <div className="empty" style={{ padding: 18 }}>Блюд нет — добавьте первое</div>
              )}
              <div className="day-foot">
                <div className="day-ctrl">
                  <button type="button" aria-label={`Меньше людей в ${n} дне`} onClick={() => step(-1)}>−</button>
                  <span>{day.effectivePeople} чел</span>
                  <button type="button" aria-label={`Больше людей в ${n} дне`} onClick={() => step(1)}>+</button>
                </div>
                <div className="day-foot-acts">
                  <Button variant="soft" size="sm" onClick={() => onAddMeal({ dayId: tripDay.id, dayDate: tripDay.dayDate, dayIndex: n })}>Добавить блюдо</Button>
                  <Button variant="ghost" size="sm" onClick={() => onAddDayProduct(tripDay.id, caption)}>Добавить продукт</Button>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default TripMenuWeb;
