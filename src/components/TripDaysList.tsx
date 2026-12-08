/**
 * Макет provisions/design-lab/trip2.html (решение владельца 07.12.2026):
 * этап ① «Меню» — дни карточками (подзадачи 2–3). Шапка дня: номер дня,
 * «День N», дата, чип «N чел» (поповер − / + / Сохранить / Отмена — состояние
 * по-прежнему живёт в `editingDay`/`dayPeopleOverride` страницы через
 * onStartEditDay) и «+» с меню «Добавить блюдо / Добавить продукт или товар /
 * Продукт на весь поход». Пустой день — только кнопка «Добавить блюдо»,
 * без текста-заглушки (ux-rules 2.4/2.5, подзадача 3).
 * Компонент презентационный: состояние (раскрытие, редактирование) и все
 * мутации приходят пропсами из страницы/хука `useTripDetail`.
 */
import {
  Plus, Users, ChevronDown, ChevronRight, PackagePlus, X,
} from 'lucide-react';

import { formatAmount } from '../utils/calculations';
import { manualForDay, manualForTrip } from '../utils/manualItems';
import type { TripManualItem } from '../api/tripManualItems';
import type { MenuDay } from '../types';
import type { Trip } from '../types/tripDetail';

import { Button } from './Button';
import { useIsMobile } from './FilterSheet';
import InfoTip from './InfoTip';
import KebabMenu from './KebabMenu';
import TripMealCard from './TripMealCard';
import type { AddMealDayContext } from './AddMealModal';

export interface TripDaysListProps {
  menuByDays: MenuDay[];
  trip: Trip;
  /** U40: ручные позиции (к дню и к походу) */
  manualItems: TripManualItem[];
  expandedDays: ReadonlySet<string>;
  /** id дня, у которого открыт поповер «людей на день» */
  editingDay: string | null;
  dayPeopleOverride: string;
  onToggleDay: (dayId: string) => void;
  onStartEditDay: (dayId: string, current: string) => void;
  onDayPeopleChange: (value: string) => void;
  onSaveDayPeople: (dayId: string) => void;
  onCancelEditDay: () => void;
  /** U40: добавить продукт к дню (не блюдо) */
  onAddDayProduct: (dayId: string, dayLabel: string) => void;
  /** FORM-meal-composition-spec §2.1: модалка «Добавить блюдо» */
  onAddMeal: (ctx: AddMealDayContext) => void;
  onOpenComposition: (dayId: string, mealId: string) => void;
  /** navigation-п.5: название блюда в карточке приёма — просмотр рецепта */
  onViewRecipe?: (recipeId: string) => void;
  onDeleteMeal: (dayId: string, mealId: string, mealName: string, dayDate: string) => void;
  onDeleteManual: (itemId: string, itemName: string) => void;
  /** U40: добавить продукт ко всему походу */
  onAddTripProduct: () => void;
}

/** Границы степпера людей дня — как в макете trip2 (#pop-people). */
const PEOPLE_MIN = 1;
const PEOPLE_MAX = 20;

export function TripDaysList(props: TripDaysListProps) {
  const {
    menuByDays, trip, manualItems, expandedDays, editingDay, dayPeopleOverride,
    onToggleDay, onStartEditDay, onDayPeopleChange, onSaveDayPeople, onCancelEditDay,
    onAddDayProduct, onAddMeal, onOpenComposition, onDeleteMeal, onDeleteManual, onViewRecipe,
    onAddTripProduct,
  } = props;
  const isMobile = useIsMobile();

  /* trip-web.html: десктопный день — подпись «ДЕНЬ 1 · 1 МАЯ, ПТ» + «N блюда»,
     панель со строками, футер со степпером людей и двумя btn-sm. */
  if (!isMobile) {
    return (
      <div className="trip-days">
        {menuByDays.map((day, idx) => {
          const tripDay = trip.days?.[idx];
          if (!tripDay) return null;
          const dayNum = idx + 1;
          const caption = new Date(day.dayDate)
            .toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' })
            .toUpperCase();
          const step = (delta: number) => {
            const n = Math.min(PEOPLE_MAX, Math.max(PEOPLE_MIN, day.effectivePeople + delta));
            onDayPeopleChange(String(n));
            window.setTimeout(() => onSaveDayPeople(tripDay.id), 0);
          };
          return (
            <section className="trip-day-desktop" key={tripDay.id} data-testid={`trip-day-${tripDay.id}`}>
              <div className="day-cap">
                <span>День {dayNum} · {caption}</span>
                <span className="day-cap__count">{day.meals.length} {day.meals.length === 1 ? 'блюдо' : 'блюда'}</span>
              </div>
              <div className="panel day-panel">
                {day.meals.length === 0 && (
                  <div className="day-empty">Нет блюд — добавьте первое</div>
                )}
                {day.meals.map((meal, mealIdx) => (
                  <TripMealCard
                    key={mealIdx}
                    meal={meal}
                    tripMeal={tripDay.meals?.[mealIdx] ?? null}
                    onOpenComposition={(mealId) => onOpenComposition(tripDay.id, mealId)}
                    onViewRecipe={onViewRecipe}
                    onDelete={(mealId, mealName) => void onDeleteMeal(tripDay.id, mealId, mealName, tripDay.dayDate)}
                  />
                ))}
                {manualForDay(manualItems, tripDay.id).length > 0 && (
                  <div className="day-manual">
                    {manualForDay(manualItems, tripDay.id).map(mi => (
                      <div className="day-manual__row" key={mi.id}>
                        <span className="meal-type">Продукт</span>
                        <span>{mi.ingredientName}: {formatAmount(mi.amount, mi.unit)}</span>
                        <button type="button" className="meal-del" aria-label={`Удалить позицию: ${mi.ingredientName}`}
                                onClick={() => void onDeleteManual(mi.id, mi.ingredientName)}>×</button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="day-foot">
                  <div className="day-stepper" role="group" aria-label={`Люди на день ${dayNum}`}>
                    <button type="button" aria-label="Меньше людей" onClick={() => step(-1)}>−</button>
                    <span>{day.effectivePeople} чел</span>
                    <button type="button" aria-label="Больше людей" onClick={() => step(1)}>+</button>
                  </div>
                  <div className="day-foot__actions">
                    <Button variant="soft" size="sm" onClick={() => onAddMeal({ dayId: tripDay.id, dayDate: tripDay.dayDate, dayIndex: dayNum })}>Добавить блюдо</Button>
                    <Button variant="ghost" size="sm" onClick={() => onAddDayProduct(tripDay.id, caption)}>Добавить продукт</Button>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
        <div className="trip-day-desktop">
          <div className="day-cap"><span>Весь поход</span></div>
          <div className="panel day-panel">
            <div className="day-foot">
              <span className="day-cap__count">Продукты и товары на весь поход</span>
              <div className="day-foot__actions">
                <Button variant="ghost" size="sm" onClick={onAddTripProduct}>Добавить продукт</Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {menuByDays.map((day, idx) => {
        const tripDay = trip.days?.[idx];
        if (!tripDay) return null;
        const isExpanded = expandedDays.has(tripDay.id);
        const dayNum = idx + 1;
        const addMealCtx = (): AddMealDayContext => ({ dayId: tripDay.id, dayDate: tripDay.dayDate, dayIndex: dayNum });
        // черновик поповера: состояние страницы; пока пусто — эффективное число дня
        const draftPeople = dayPeopleOverride !== '' ? dayPeopleOverride : String(day.effectivePeople);
        const stepPeople = (delta: number) => {
          const n = Math.min(PEOPLE_MAX, Math.max(PEOPLE_MIN, (parseInt(draftPeople, 10) || PEOPLE_MIN) + delta));
          onDayPeopleChange(String(n));
        };

        return (
          <div key={tripDay.id} className="dayblock rounded-xl overflow-hidden" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
            {/* Шапка дня (макет .day): номер, «День N», дата, чип «N чел», «+» */}
            <div
              className="day trip-day__head"
              data-testid={`day-header-${tripDay.id}`}
              onClick={() => onToggleDay(tripDay.id)}
            >
              <div className="day-meta trip-day__meta">
                {isExpanded
                  ? <ChevronDown size={18} aria-hidden style={{ color: 'var(--muted)' }} />
                  : <ChevronRight size={18} aria-hidden style={{ color: 'var(--muted)' }} />}
                <span className="day-num trip-day__num" aria-hidden="true">{dayNum}</span>
                <div className="min-w-0">
                  <p className="day-name trip-day__name">День {dayNum}</p>
                  <p className="day-date trip-day__date">
                    {new Date(day.dayDate).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' })}
                  </p>
                </div>
              </div>
              <div className="trip-day__tools">
                {/* ux-rules 1.3: одно значение «N чел» — на кнопке дня (override-бейдж
                    и подзаголовок «N приёмов • N чел.» больше не дублируют его) */}
                <button
                  type="button"
                  className="trip-day__people touch-hit"
                  title="Изменить количество людей"
                  aria-label={`Люди на день ${dayNum}`}
                  onClick={(e) => { e.stopPropagation(); onStartEditDay(tripDay.id, String(day.effectivePeople)); }}
                >
                  <Users size={13} aria-hidden />
                  {day.effectivePeople} чел
                </button>
                {/* «+» с меню (макет #pop-add): блюдо / продукт к дню / продукт на весь поход.
                    Клик по «+» не сворачивает день (KebabMenu гасит propagation). */}
                <KebabMenu
                  icon={<Plus size={16} />}
                  label={`Добавить в день ${dayNum}`}
                  testId={`day-add-${tripDay.id}`}
                  items={[
                    { id: 'meal', label: 'Добавить блюдо', testId: `day-add-${tripDay.id}-meal`, onSelect: () => onAddMeal(addMealCtx()) },
                    { id: 'product', label: 'Добавить продукт или товар', testId: `day-add-${tripDay.id}-product`, onSelect: () => onAddDayProduct(tripDay.id, new Date(tripDay.dayDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })) },
                    { id: 'trip-product', label: 'Продукт на весь поход', testId: `day-add-${tripDay.id}-trip-product`, onSelect: onAddTripProduct },
                  ]}
                />
              </div>
            </div>

            {/* Поповер «люди на день» (макет #pop-people): − / + / Сохранить / Отмена.
                Открывается только у редактируемого дня — правка дня d1 не трогает d2. */}
            {editingDay === tripDay.id && (
              <div
                className="trip-day__pop"
                data-testid={`day-people-pop-${tripDay.id}`}
                role="group"
                aria-label={`Люди на день ${dayNum}`}
                onClick={(e) => e.stopPropagation()}
              >
                <p className="trip-day__pop-title">День {dayNum}</p>
                <div className="trip-day__pop-row">
                  <span className="trip-day__pop-label">Человек</span>
                  <div className="trip-day__stepper">
                    <button type="button" className="trip-day__step" aria-label="Меньше людей" onClick={() => stepPeople(-1)}>−</button>
                    <span className="trip-day__step-val" aria-live="polite">{draftPeople}</span>
                    <button type="button" className="trip-day__step" aria-label="Больше людей" onClick={() => stepPeople(1)}>+</button>
                  </div>
                </div>
                <div className="trip-day__pop-foot">
                  <Button variant="ghost" size="sm" onClick={onCancelEditDay} aria-label="Отмена">Отмена</Button>
                  <Button variant="primary" size="sm" onClick={() => onSaveDayPeople(tripDay.id)} aria-label="Сохранить количество людей">Сохранить</Button>
                </div>
              </div>
            )}

            {/* Приёмы пищи (макет .meal) и ручные позиции дня — только в раскрытом дне */}
            {isExpanded && (
              <div style={{ borderTop: '1px solid var(--border)' }}>
                {day.meals.map((meal, mealIdx) => {
                  const tripMeal = tripDay.meals?.[mealIdx];
                  return (
                    <TripMealCard
                      key={mealIdx}
                      meal={meal}
                      tripMeal={tripMeal ?? null}
                      onOpenComposition={(mealId) => onOpenComposition(tripDay.id, mealId)}
                      onViewRecipe={onViewRecipe}
                      onDelete={(mealId, mealName) => void onDeleteMeal(tripDay.id, mealId, mealName, tripDay.dayDate)}
                    />
                  );
                })}
                {/* U40: ручные позиции дня (антисептик во вторник и т.п.) */}
                {manualForDay(manualItems, tripDay.id).length > 0 && (
                  <div className="px-4 py-2 pl-12 flex flex-wrap gap-2" style={{ borderTop: '1px solid var(--border)' }}>
                    {manualForDay(manualItems, tripDay.id).map(mi => (
                      <span key={mi.id} className="text-xs px-2 py-1 rounded inline-flex items-center gap-1.5"
                        style={{ background: 'color-mix(in srgb, var(--wave-400) 12%, transparent)', color: 'var(--text)' }}>
                        <PackagePlus size={11} style={{ color: 'var(--w1)' }} />
                        {mi.ingredientName}: {formatAmount(mi.amount, mi.unit)}
                        {mi.note ? ` · ${mi.note}` : ''}
                        <button
                          onClick={() => void onDeleteManual(mi.id, mi.ingredientName)}
                          aria-label={`Удалить позицию: ${mi.ingredientName}`}
                          className="icon-action p-0.5 rounded"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ux-rules 2.5: базовая точка входа дня — большая кнопка «Добавить блюдо»
                (макет .add-row); в пустом дне она единственный контент — текста-заглушки
                «Блюд пока нет» нет (ux-rules 2.4, подзадача 3) */}
            <button
              type="button"
              className="add-row"
              aria-label={`Добавить блюдо в день ${dayNum}`}
              onClick={() => onAddMeal(addMealCtx())}
            >
              <Plus size={16} aria-hidden />
              Добавить блюдо
            </button>
          </div>
        );
      })}

      {/* Fix-4 (п.3): «Продукты к походу» — не одинокая кнопка в шапке, а
          логичная карточка-«дополнительный день» в конце списка дней: те же
          формы/чипы, что у дней, понятно что это про ВЕСЬ поход. */}
      <div className="rounded-xl overflow-hidden" style={{ background: 'var(--surface)', border: '1px dashed var(--line-strong)' }}>
        <div className="flex items-center justify-between p-4">
          <div className="flex items-center gap-3">
            <span className="p-2 rounded-[10px]" style={{ background: 'color-mix(in srgb, var(--wave-400) 12%, transparent)' }}>
              <PackagePlus size={18} style={{ color: 'var(--w1)' }} />
            </span>
            <div>
              {/* bugs-trip-menu-stage пп.1–2: заголовок приглашает добавить, когда
                  позиций ещё нет; пояснение про ручные позиции — в InfoTip, счётчик
                  «N поз.» сохранён в заголовке */}
              <p className="font-semibold flex items-center gap-1.5 keep-pair" style={{ color: 'var(--text)' }}>
                {manualForTrip(manualItems).length > 0
                  ? <>Продукты и товары <span className="text-xs font-normal" style={{ color: 'var(--muted)' }}>· {manualForTrip(manualItems).length} поз.</span></>
                  : 'Добавить продукты и товары…'}
                <InfoTip
                  label="Что добавляют к походу"
                  text="Ручные позиции: аптечка, антисептик, топливо… — продукты и товары, которые берутся на весь поход, а не в конкретный день. Они попадают в закупку и в чек наравне с ингредиентами блюд."
                />
              </p>
            </div>
          </div>
          {/* Fix-6 (п.2): та же иконка-кнопка, что у дня («добавить продукт»), — единообразно;
              bugs-trip-menu-stage п.3 — та же формулировка, bugs-app-ui п.5 — .icon-action */}
          <button
            onClick={onAddTripProduct}
            className="icon-action p-1.5 rounded touch-hit shrink-0"
            title="Добавить продукт или товар (на весь поход)"
            aria-label="Добавить продукт или товар (на весь поход)"
          >
            <PackagePlus size={16} />
          </button>
        </div>
        {manualForTrip(manualItems).length > 0 && (
          <div className="px-4 pb-3 flex flex-wrap gap-2">
            {manualForTrip(manualItems).map(mi => (
              <span key={mi.id} className="text-xs px-2 py-1 rounded inline-flex items-center gap-1.5"
                style={{ background: 'color-mix(in srgb, var(--wave-400) 12%, transparent)', color: 'var(--text)' }}>
                <PackagePlus size={11} style={{ color: 'var(--w1)' }} />
                {mi.ingredientName}: {formatAmount(mi.amount, mi.unit)}
                {mi.note ? ` · ${mi.note}` : ''}
                <button
                  onClick={() => void onDeleteManual(mi.id, mi.ingredientName)}
                  aria-label={`Удалить позицию: ${mi.ingredientName}`}
                  className="icon-action p-0.5 rounded"
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default TripDaysList;
