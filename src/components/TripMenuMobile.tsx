import { ChevronLeft, MoreVertical, Plus, Trash2 } from 'lucide-react';

import type { MenuDay } from '../types';
import type { Trip } from '../types/tripDetail';
import type { TripManualItem } from '../api/tripManualItems';
import { pluralize } from '../utils/pluralize';
import { mealTypeLabels } from '../utils/text';

const STAGES = [['menu', 'Меню'], ['shopping', 'Состав'], ['store', 'Магазин'], ['checks', 'Чеки'], ['ready', 'Итог']] as const;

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
}

/** k1223: мобильное «Меню» похода по trip2.html. */
export default function TripMenuMobile(props: TripMenuMobileProps) {
  const { trip, menuByDays, manualItems, stage, onStage, onBack, onDayPeopleChange, onSaveDayPeople, onAddMeal, onAddDayProduct, onOpenComposition, onDeleteMeal } = props;
  return (
    <div className="m-trip" data-testid="m-trip-menu">
      <div className="m-topbar">
        <button type="button" className="ico" aria-label="Назад" onClick={onBack}><ChevronLeft size={20} /></button>
        <h1>{trip.name}</h1>
        <button type="button" className="ico" aria-label="Ещё"><MoreVertical size={18} /></button>
      </div>

      <div className="seg m-stages" role="tablist" aria-label="Этапы похода">
        {STAGES.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={stage === id} onClick={() => onStage(id)}>{label}</button>
        ))}
      </div>

      <div className="m-days">
        {menuByDays.map((day, idx) => {
          const tripDay = trip.days?.[idx];
          if (!tripDay) return null;
          const n = idx + 1;
          const date = new Date(day.dayDate);
          const caption = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
          const manual = manualItems.filter(mi => mi.dayId === tripDay.id);
          const step = (delta: number) => {
            const next = Math.min(20, Math.max(1, day.effectivePeople + delta));
            onDayPeopleChange(String(next));
            window.setTimeout(() => onSaveDayPeople(tripDay.id), 0);
          };
          return (
            <div className="m-day" key={tripDay.id} data-testid={'m-day-' + tripDay.id}>
              <div className="day-label">
                <span>День {n} · {caption}</span>
                <span className="day-label-cnt">{day.meals.length} {pluralize(day.meals.length, ['блюдо', 'блюда', 'блюд'])}</span>
              </div>

              <div className="m-meals">
                {day.meals.map((meal, mi) => {
                  const tm = tripDay.meals?.[mi];
                  return (
                    <div key={mi} className="meal meal--row" data-testid="m-meal-row" role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' && tm) onOpenComposition(String(tripDay.id), String(tm.id)); }}
                      onClick={() => { if (tm) onOpenComposition(String(tripDay.id), String(tm.id)); }}>
                      <div className="meal-type">{mealTypeLabels[meal.mealType]}</div>
                      <div className="meal-body"><div className="meal-name">{meal.recipeName}</div></div>
                      <button type="button" className="meal-del" aria-label={`Убрать ${meal.recipeName}`}
                        onClick={(e) => { e.stopPropagation(); if (tm) onDeleteMeal(String(tripDay.id), String(tm.id), meal.recipeName, tripDay.dayDate); }}>
                        <Trash2 size={16} aria-hidden />
                      </button>
                    </div>
                  );
                })}
                {manual.map(mi => (
                  <div className="meal meal--row" key={mi.id}>
                    <span className="meal-type">Продукт</span>
                    <span className="meal-name">{mi.ingredientName}</span>
                    <span />
                  </div>
                ))}
                {day.meals.length === 0 && manual.length === 0 && <div className="empty">Блюд нет — добавьте первое</div>}
                <button type="button" className="add-row" onClick={() => onAddMeal({ dayId: String(tripDay.id), dayDate: tripDay.dayDate, dayIndex: n })}>
                  <Plus size={16} aria-hidden /> Добавить блюдо
                </button>
              </div>

              <div className="m-day-foot">
                <div className="day-ctrl">
                  <button type="button" aria-label="Меньше людей" onClick={() => step(-1)}>−</button>
                  <span>{day.effectivePeople} чел</span>
                  <button type="button" aria-label="Больше людей" onClick={() => step(1)}>+</button>
                </div>
                <button type="button" className="add-product" onClick={() => onAddDayProduct(String(tripDay.id), caption)}>Добавить продукт</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
