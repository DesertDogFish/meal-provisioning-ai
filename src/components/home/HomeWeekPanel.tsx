/**
 * k1672 (домашний режим): экран-панель «меню на неделю / список закупки».
 *
 * Оба генератора уже чистые (planWeeklyMenu, aggregateShopping); здесь они
 * подключены к UI: сегмент переключает вид, меню раскладывается по дням и приёмам,
 * закупка агрегирует ингредиенты всех блюд меню. Каталог приходит пропсами -
 * панель не знает, откуда данные (страница/офлайн-кэш), и не дублирует загрузку.
 */
import { useMemo, useState } from 'react';

import type { MealType } from '../../types';
import { planWeeklyMenu } from '../../utils/weeklyMenu';
import { aggregateShopping, type ShoppingIngredient } from '../../utils/weeklyShopping';

const MEAL_LABEL: Record<MealType, string> = {
  BREAKFAST: 'Завтрак',
  LUNCH: 'Обед',
  DINNER: 'Ужин',
  SNACK: 'Перекус',
};

export interface HomeWeekRecipe {
  id: string;
  name: string;
  mealType?: MealType | null;
  ingredients: ShoppingIngredient[];
}

export interface HomeWeekPanelProps {
  recipes: HomeWeekRecipe[];
  /** Первый день, ISO; по умолчанию сегодня. */
  start?: string;
  days?: number;
}

export default function HomeWeekPanel({ recipes, start, days = 7 }: HomeWeekPanelProps) {
  const [view, setView] = useState<'menu' | 'shopping'>('menu');
  const startDate = start ?? new Date().toISOString().slice(0, 10);
  const menu = useMemo(() => planWeeklyMenu({ start: startDate, days, recipes }), [startDate, days, recipes]);
  const shopping = useMemo(
    () => aggregateShopping(menu.map((slot) => slot.recipeId), recipes.map((r) => ({ id: r.id, ingredients: r.ingredients }))),
    [menu, recipes],
  );
  const nameOf = useMemo(() => new Map(recipes.map((r) => [r.id, r.name])), [recipes]);

  if (!recipes.length) {
    return (
      <div className="home-week" data-testid="home-week-empty">
        Нет блюд в каталоге — меню и закупку не из чего собрать.
      </div>
    );
  }

  return (
    <section className="home-week" data-testid="home-week-panel">
      <div className="seg" role="tablist" aria-label="Меню или закупка">
        <button type="button" role="tab" aria-selected={view === 'menu'} onClick={() => setView('menu')}>
          Меню на неделю
        </button>
        <button type="button" role="tab" aria-selected={view === 'shopping'} onClick={() => setView('shopping')}>
          Список закупки
        </button>
      </div>
      {view === 'menu' ? (
        <ul className="home-week-menu" data-testid="home-week-menu">
          {menu.map((slot) => (
            <li key={slot.date + slot.mealType}>
              <span>{slot.date}</span> <b>{MEAL_LABEL[slot.mealType]}</b>{' '}
              <span>{slot.recipeId ? nameOf.get(slot.recipeId) ?? slot.recipeId : '—'}</span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="home-week-shop" data-testid="home-week-shopping">
          {shopping.length ? (
            shopping.map((line) => (
              <li key={line.name + '|' + line.unit}>
                {line.name} <b>{line.amount} {line.unit}</b>
              </li>
            ))
          ) : (
            <li>Закупка пуста</li>
          )}
        </ul>
      )}
    </section>
  );
}
