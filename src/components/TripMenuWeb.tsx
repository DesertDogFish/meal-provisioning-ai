import { X } from 'lucide-react';

import type { MenuDay, Trip } from '../types';
import type { TripManualItem } from '../api/tripManualItems';
import { formatAmount } from '../utils/calculations';
import { pluralize } from '../utils/pluralize';
import { mealTypeLabels } from '../utils/text';
import { useOffline } from '../hooks/useOffline';
import { useMenuDrag } from '../hooks/useMenuDrag';

import { Button } from './Button';
import { DragGrip } from './DragGrip';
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
  /** k2938: бросок блюда — день и строка, перед которой встать (null = в конец). */
  onMoveMeal?: (mealId: string, toDayId: string, beforeMealId: string | null) => void;
  /** k2938: бросок продукта из блока дня. */
  onMoveManual?: (itemId: string, toDayId: string, beforeItemId: string | null) => void;
}

export function TripMenuWeb({
  menuByDays, trip, manualItems, onDayPeopleChange, onSaveDayPeople,
  onAddMeal, onAddDayProduct, onOpenComposition, onDeleteMeal, onDeleteManual,
  onMoveMeal, onMoveManual,
}: TripMenuWebProps) {
  // k2116: офлайн-баннер над работающим экраном.
  const { online } = useOffline();
  // k2938: жест общий для блюд и продуктов; строка сама говорит, что она такое.
  const drag = useMenuDrag((payload, target) => {
    if (payload.kind === 'meal') onMoveMeal?.(payload.id, target.dayId, target.beforeId);
    else onMoveManual?.(payload.id, target.dayId, target.beforeId);
  });
  return (
    <div className="days">
      <ScreenStateView offline={!online} />
      {menuByDays.map((day, idx) => {
        const tripDay = trip.days?.[idx];
        if (!tripDay) return null;
        const n = idx + 1;
        const date = new Date(day.dayDate);
        const caption = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) + ', ' + date.toLocaleDateString('ru-RU', { weekday: 'short' });
        const manual = manualItems.filter(mi => mi.dayId === String(tripDay.id));
        const step = (delta: number) => {
          const next = Math.min(20, Math.max(1, day.effectivePeople + delta));
          onDayPeopleChange(String(next));
          window.setTimeout(() => onSaveDayPeople(tripDay.id), 0);
        };
        return (
          <div className="day" key={tripDay.id} data-testid={'trip-day-' + tripDay.id}>
            <div className="section-label day-label">
              <span>День {n} · {caption}</span>
              <span className="day-label-right">{day.meals.length} {pluralize(day.meals.length, ['блюдо', 'блюда', 'блюд'])}</span>
            </div>
            <div className="panel day-panel" data-drop-day={String(tripDay.id)}>
              {day.meals.map((meal, mi) => {
                const tm = tripDay.meals?.[mi] ?? null;
                return (
                  <TripMealCard key={tm ? String(tm.id) : 'local-' + mi} meal={meal} tripMeal={tm}
                    dragRowProps={tm ? { 'data-drag-row': '', 'data-drag-kind': 'meal', 'data-drag-id': String(tm.id) } : undefined}
                    dragHandle={tm ? (
                      <DragGrip className="meal-grip"
                        label={'Перетащить ' + (meal.recipeName ?? 'блюдо') + ' — в другой день или на другое место'}
                        onPointerDown={(e) => drag.start(e, { kind: 'meal', id: String(tm.id), meta: mealTypeLabels[meal.mealType], label: meal.recipeName ?? '' })} />
                    ) : undefined}
                    onOpenComposition={(id) => onOpenComposition(String(tripDay.id), id)}
                    onDelete={(id, name) => onDeleteMeal(String(tripDay.id), id, name, tripDay.dayDate)} />
                );
              })}
              {manual.map(mi => (
                <div className="meal" key={mi.id} data-drag-row data-drag-kind="manual" data-drag-id={String(mi.id)}>
                  <DragGrip className="meal-grip" label={'Перетащить ' + mi.ingredientName + ' — в другой день'}
                    onPointerDown={(e) => drag.start(e, { kind: 'manual', id: String(mi.id), meta: formatAmount(mi.amount, mi.unit), label: mi.ingredientName })} />
                  <div className="meal-type">Продукт</div>
                  <div className="meal-name">{mi.ingredientName} — {formatAmount(mi.amount, mi.unit)}</div>
                  <span />
                  <button
                    type="button"
                    className="meal-del"
                    onClick={(e) => { e.stopPropagation(); onDeleteManual(mi.id, mi.ingredientName); }}
                    aria-label={'Удалить позицию: ' + mi.ingredientName}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
              {day.meals.length === 0 && manual.length === 0 && (
                <div className="day-empty-drop">Перетащите блюдо сюда или нажмите «Добавить блюдо»</div>
              )}
              <div className="day-foot">
                <div className="day-ctrl">
                  <button type="button" aria-label={'Меньше людей в ' + n + ' дне'} onClick={() => step(-1)}>−</button>
                  <span>{day.effectivePeople} чел</span>
                  <button type="button" aria-label={'Больше людей в ' + n + ' дне'} onClick={() => step(1)}>+</button>
                </div>
                <div className="day-foot-acts">
                  <Button variant="soft" size="sm" onClick={() => onAddMeal({ dayId: String(tripDay.id), dayDate: tripDay.dayDate, dayIndex: n })}>Добавить блюдо</Button>
                  <Button variant="ghost" size="sm" onClick={() => onAddDayProduct(String(tripDay.id), caption)}>Добавить продукт</Button>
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
