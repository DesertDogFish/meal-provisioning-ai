import type { MenuDay } from '../types';
import type { Trip } from '../types/tripDetail';
import type { TripManualItem } from '../api/tripManualItems';
import { manualForDay, manualForTrip } from '../utils/manualItems';
import { pluralize } from '../utils/pluralize';
import { mealTypeLabels } from '../utils/text';
import { unitShortLabel } from '../utils/format';
import { useOffline } from '../hooks/useOffline';
import { useMenuDrag } from '../hooks/useMenuDrag';

import { DragGrip } from './DragGrip';
import { ScreenStateView } from './ScreenStateViews';
import { TripDayPeoplePopover } from './TripDayPeoplePopover';

export interface TripMenuMobileProps {
  trip: Trip;
  menuByDays: MenuDay[];
  manualItems: TripManualItem[];
  stage: string;
  onStage: (s: 'menu' | 'shopping' | 'store' | 'checks' | 'ready') => void;
  onBack: () => void;
  onDayPeopleChange: (value: string) => void;
  onSaveDayPeople: (dayId: string, value: number) => void;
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

/** SVG макета дословно: `＋` — trip2.html:add-row, `✕` — meal-del/manual-del. */
function PlusIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
function XIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

/**
 * Количество ручной позиции — как в макете (String(m.amt).replace('.', ',') + unit):
 * значение в учётной единице продукта, «0,2 кг» / «1 шт». Не пересчитываем в г/мл
 * (formatAmount/formatQty дают «200 г» для 0,2 кг — в .row-amt это расходится
 * с макетом, гейт такое не видит: у роли сравниваются только шрифт/цвет).
 */
function manualAmount(amount: number, unit: string): string {
  const value = Number(amount);
  const text = Number.isFinite(value)
    ? value.toLocaleString('ru-RU', { maximumFractionDigits: 3 })
    : '—';
  return text + ' ' + unitShortLabel(unit);
}

/**
 * Pixel-parity пилот: DOM ровно как renderMenu() из provisions/design-lab/trip2.html
 * (шапка и док живут вне компонента — в TripActions / StageTabBar).
 * Props, поведение и data-testid сохранены; мёртвые .m-topbar/.m-stages удалены.
 *
 * k1687: ручные позиции — manualFor(di) (блок «Добавлено к дню») и manualTrip()
 * (секция «На весь поход» после дней). Позиции берутся из manualItems (API
 * GET /trips/{id}/manual-items), фильтрация — хелперами manualForDay/manualForTrip.
 *
 * k2938: ручки и pointer-DnD блюд/продуктов внутри дня и между днями, чип «N чел»
 * с поповером, пунктирная подсказка пустого дня.
 */
export default function TripMenuMobile(props: TripMenuMobileProps) {
  const { trip, menuByDays, manualItems, onDayPeopleChange, onSaveDayPeople, onAddMeal, onAddDayProduct, onOpenComposition, onDeleteMeal, onDeleteManual, onMoveMeal, onMoveManual } = props;
  // k2116: офлайн-баннер над работающим экраном.
  const { online } = useOffline();
  const tripManual = manualForTrip(manualItems);
  const drag = useMenuDrag((payload, target) => {
    if (payload.kind === 'meal') onMoveMeal?.(payload.id, target.dayId, target.beforeId);
    else onMoveManual?.(payload.id, target.dayId, target.beforeId);
  });

  /** draggable=false — позиции «на весь поход»: их не тащим (правило 8 задачи). */
  const manualRows = (items: TripManualItem[], draggable = true) => items.map(mi => (
    <div className="manual-row" key={mi.id} {...(draggable ? { 'data-drag-row': '', 'data-drag-kind': 'manual', 'data-drag-id': String(mi.id) } : {})}>
      {draggable && (
        <DragGrip className="manual-grip" size={12} label={'Перетащить ' + mi.ingredientName + ' — в другой день'}
          onPointerDown={(e) => drag.start(e, { kind: 'manual', id: String(mi.id), meta: manualAmount(mi.amount, mi.unit), label: mi.ingredientName })} />
      )}
      <span className="manual-name">{mi.ingredientName}</span>
      <span className="manual-right">
        <span className="row-amt">{manualAmount(mi.amount, mi.unit)}</span>
        <button type="button" className="manual-del" aria-label={'Удалить позицию: ' + mi.ingredientName}
          title="Убрать"
          onClick={(e) => { e.stopPropagation(); onDeleteManual(String(mi.id), mi.ingredientName); }}>
          <XIcon size={14} />
        </button>
      </span>
    </div>
  ));

  return (
    <div className="m-trip m-trip-menu" data-testid="m-trip-menu">
      <ScreenStateView offline={!online} />
      <div className="m-days">
        {menuByDays.map((day, idx) => {
          const tripDay = trip.days?.[idx];
          if (!tripDay) return null;
          const n = idx + 1;
          const caption = new Date(day.dayDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
          const manual = manualForDay(manualItems, tripDay.id);
          return (
            <div className="day-wrap" key={tripDay.id} data-testid={'m-day-' + tripDay.id}>
              <div className="card-label day-label">
                <span>День {n} · {caption}</span>
                <span className="day-label-right">
                  <TripDayPeoplePopover dayId={String(tripDay.id)} dayNumber={n} people={day.effectivePeople}
                    onChange={onDayPeopleChange} onSave={onSaveDayPeople} />
                  <span className="day-label-cnt">{day.meals.length} {pluralize(day.meals.length, ['блюдо', 'блюда', 'блюд'])}</span>
                </span>
              </div>
              <section className="dayblock">
                <div className="day" data-drop-day={String(tripDay.id)}>
                  {day.meals.map((meal, mi) => {
                    const tm = tripDay.meals?.[mi];
                    return (
                      <div key={tm ? String(tm.id) : 'local-' + mi} className="meal" data-testid="m-meal-row" role="button" tabIndex={0}
                        data-drag-row data-drag-kind="meal" data-drag-id={tm ? String(tm.id) : undefined}
                        onKeyDown={(e) => { if (e.key === 'Enter' && tm) onOpenComposition(String(tripDay.id), String(tm.id)); }}
                        onClick={() => { if (tm) onOpenComposition(String(tripDay.id), String(tm.id)); }}>
                        {tm && (
                          <DragGrip className="meal-grip" label={'Перетащить ' + (meal.recipeName ?? 'блюдо') + ' — в другой день или на другое место'}
                            onPointerDown={(e) => drag.start(e, { kind: 'meal', id: String(tm.id), meta: mealTypeLabels[meal.mealType], label: meal.recipeName ?? '' })} />
                        )}
                        <div className="meal-type">{mealTypeLabels[meal.mealType]}</div>
                        <div className="meal-body"><div className="meal-name">{meal.recipeName}</div></div>
                        <button type="button" className="meal-del" aria-label={'Убрать ' + meal.recipeName} title="Убрать"
                          onClick={(e) => { e.stopPropagation(); if (tm) onDeleteMeal(String(tripDay.id), String(tm.id), meal.recipeName, tripDay.dayDate); }}>
                          <XIcon size={15} />
                        </button>
                      </div>
                    );
                  })}
                  {manual.length > 0 && (
                    <div className="manual-block">
                      <div className="manual-h">Добавлено к дню <span className="manual-cnt">{manual.length}</span></div>
                      {manualRows(manual)}
                    </div>
                  )}
                  {day.meals.length === 0 && manual.length === 0 && (
                    <div className="day-empty-drop">Перетащите блюдо сюда или нажмите «Добавить блюдо»</div>
                  )}
                </div>
                <div className="day-add" style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="add-row" aria-label={'Добавить блюдо в день ' + n}
                    onClick={() => onAddMeal({ dayId: String(tripDay.id), dayDate: tripDay.dayDate, dayIndex: n })}>
                    <PlusIcon size={16} /> Добавить блюдо
                  </button>
                  <button type="button" className="add-row" aria-label={'Добавить продукт в день ' + n}
                    onClick={() => onAddDayProduct(String(tripDay.id), caption)}>
                    <PlusIcon size={16} /> Добавить продукт
                  </button>
                </div>
              </section>
            </div>
          );
        })}
        {/* k1687: manualTrip() макета — позиции «на весь поход» (добавляются через
            «Добавить продукт» → область «На весь поход»). Без этой секции такие
            позиции в меню не видны, хотя в закупке/итоге они учитываются. */}
        {tripManual.length > 0 && (
          <section className="dayblock tripblock">
            <div className="day">
              <div className="day-meta">
                <span className="day-num">∑</span>
                <div>
                  <div className="day-name">На весь поход</div>
                  <div className="day-date">не привязано к дню</div>
                </div>
              </div>
            </div>
            <div className="manual-block manual-block--trip">
              {manualRows(tripManual, false)}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
