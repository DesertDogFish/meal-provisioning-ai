import { Plus, X } from 'lucide-react';

import type { MenuDay } from '../types';
import type { Trip } from '../types/tripDetail';
import type { TripManualItem } from '../api/tripManualItems';
import { pluralize } from '../utils/pluralize';
import { mealTypeLabels } from '../utils/text';
import { formatAmount } from '../utils/calculations';

export interface TripMenuMobileProps {
  trip: Trip;
  menuByDays: MenuDay[];
  manualItems: TripManualItem[];
  stage: string;
  onStage: (s: 'menu' | 'shopping' | 'store' | 'checks' | 'ready') => void;
  onBack: () => void;
  onDayPeopleChange: (value: string) => void;
  onSaveDayPeople: (dayId: string) => void;
  onAddMeal: (ctx: { dayId: string; dayDate: string; dayIndex: number }) => void;
  onAddDayProduct: (dayId: string, label: string) => void;
  onOpenComposition: (dayId: string, mealId: string) => void;
  onDeleteMeal: (dayId: string, mealId: string, name: string, date: string) => void;
  onDeleteManual: (id: string, name: string) => void;
}

/**
 * Pixel-parity пилот: DOM ровно как `renderMenu()` из provisions/design-lab/trip2.html
 * (шапка и док живут вне компонента — в TripActions / StageTabBar).
 * Props, поведение и data-testid сохранены; мёртвые `.m-topbar`/`.m-stages` удалены.
 */
export default function TripMenuMobile(props: TripMenuMobileProps) {
  const { trip, menuByDays, manualItems, onAddMeal, onAddDayProduct, onOpenComposition, onDeleteMeal, onDeleteManual } = props;
  return (
    <div className="m-trip m-trip-menu" data-testid="m-trip-menu">
      <div className="m-days">
        {menuByDays.map((day, idx) => {
          const tripDay = trip.days?.[idx];
          if (!tripDay) return null;
          const n = idx + 1;
          const caption = new Date(day.dayDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
          const manual = manualItems.filter(mi => mi.dayId === tripDay.id);
          return (
            <div className="day-wrap" key={tripDay.id} data-testid={'m-day-' + tripDay.id}>
              <div className="card-label day-label">
                <span>День {n} · {caption}</span>
                <span className="day-label-cnt">{day.meals.length} {pluralize(day.meals.length, ['блюдо', 'блюда', 'блюд'])}</span>
              </div>
              <section className="dayblock">
                <div className="day">
                  {day.meals.map((meal, mi) => {
                    const tm = tripDay.meals?.[mi];
                    return (
                      <div key={mi} className="meal" data-testid="m-meal-row" role="button" tabIndex={0}
                        onKeyDown={(e) => { if (e.key === 'Enter' && tm) onOpenComposition(String(tripDay.id), String(tm.id)); }}
                        onClick={() => { if (tm) onOpenComposition(String(tripDay.id), String(tm.id)); }}>
                        <div className="meal-type">{mealTypeLabels[meal.mealType]}</div>
                        <div className="meal-body"><div className="meal-name">{meal.recipeName}</div></div>
                        <button type="button" className="meal-del" aria-label={`Убрать ${meal.recipeName}`} title="Убрать"
                          onClick={(e) => { e.stopPropagation(); if (tm) onDeleteMeal(String(tripDay.id), String(tm.id), meal.recipeName, tripDay.dayDate); }}>
                          <X size={15} aria-hidden />
                        </button>
                      </div>
                    );
                  })}
                  {manual.length > 0 && (
                    <div className="manual-block">
                      <div className="manual-h">Добавлено к дню <span className="manual-cnt">{manual.length}</span></div>
                      {manual.map(mi => (
                        <div className="manual-row" key={mi.id}>
                          <span className="manual-name">{mi.ingredientName}</span>
                          <span className="manual-right">
                            <span className="row-amt">{formatAmount(mi.amount, mi.unit)}</span>
                            <button type="button" className="manual-del" aria-label={`Удалить позицию: ${mi.ingredientName}`}
                              onClick={(e) => { e.stopPropagation(); onDeleteManual(String(mi.id), mi.ingredientName); }}>
                              <X size={14} aria-hidden />
                            </button>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {day.meals.length === 0 && manual.length === 0 && (
                    <div className="day-empty">Блюд нет — добавьте первое</div>
                  )}
                </div>
                <div className="day-add" style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="add-row" aria-label={`Добавить блюдо в день ${n}`}
                    onClick={() => onAddMeal({ dayId: String(tripDay.id), dayDate: tripDay.dayDate, dayIndex: n })}>
                    <Plus size={16} aria-hidden /> Добавить блюдо
                  </button>
                  <button type="button" className="add-row" aria-label={`Добавить продукт в день ${n}`}
                    onClick={() => onAddDayProduct(String(tripDay.id), caption)}>
                    <Plus size={16} aria-hidden /> Добавить продукт
                  </button>
                </div>
              </section>
            </div>
          );
        })}
      </div>
    </div>
  );
}
