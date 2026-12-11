import { describe, expect, it } from 'vitest';

import type { RecipeCategory } from '../types';

import {
  categoriesForShowcase, dishCards, dishesOfCategory, filterDishes, findCategoryBySlug,
  globalDishes, toDishCard,
} from './recipesMarketplace';

const category = (id: number, name: string, dishCount?: number): RecipeCategory =>
  ({ id, name, imageUrl: null, ...(dishCount === undefined ? {} : { dishCount }) });

const dish = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  category: 'КАШИ',
  cookMinutes: 10,
  baseServings: 2,
  ingredients: [{ ingredientId: 'i1', amount: 1 }],
  ...extra,
}) as never;

describe('recipesMarketplace — выборки витрины (k1691 шаги 4–5)', () => {
  it('глобальные блюда: снапшоты похода отсеиваются', () => {
    const list = [dish('a', 'Овсянка'), dish('b', 'Суп', { tripId: 37 })];
    expect(globalDishes(list).map((d) => d.id)).toEqual(['a']);
  });

  it('поиск по названию и составу, регистр не важен', () => {
    const a = dish('a', 'Овсянка с сухофруктами');
    const b = dish('b', 'Гречка', { ingredients: [{ ingredientId: 'p', amount: 1, ingredient: { id: 'p', name: 'Гречка' } }] });
    expect(filterDishes([a, b], 'овсян').map((d) => d.id)).toEqual(['a']);
    expect(filterDishes([a, b], 'гречк').map((d) => d.id)).toEqual(['b']);
    expect(filterDishes([a, b], '   ')).toHaveLength(2);
  });

  it('счётчик категории: серверное число приоритетно, иначе считается по данным', () => {
    const cats = [category(1, 'КАШИ', 7), category(2, 'СУПЫ')];
    const list = [dish('a', 'Овсянка'), dish('b', 'Борщ', { category: 'СУПЫ' })];
    const shown = categoriesForShowcase(cats, list);
    expect(shown.find((c) => c.id === 1)?.dishCount).toBe(7);
    expect(shown.find((c) => c.id === 2)?.dishCount).toBe(1);
  });

  it('слаг категории ищется по макету и по числовому id', () => {
    const cats = [category(1, 'КАШИ', 2), category(2, 'СУПЫ', 0)];
    expect(findCategoryBySlug(cats, 'kashi')?.id).toBe(1);
    expect(findCategoryBySlug(cats, '2')?.id).toBe(2);
    expect(findCategoryBySlug(cats, 'nope')).toBeNull();
    expect(findCategoryBySlug(cats, null)).toBeNull();
  });

  it('блюда категории и карточки с сортировкой', () => {
    const kashi = category(1, 'КАШИ');
    const list = [
      dish('a', 'Ячневая', { cookMinutes: 30 }),
      dish('b', 'Овсянка', { cookMinutes: 5 }),
      dish('c', 'Борщ', { category: 'СУПЫ', cookMinutes: 1 }),
    ];
    const ofCategory = dishesOfCategory(list, kashi);
    expect(ofCategory.map((d) => d.id)).toEqual(['a', 'b']);
    expect(dishCards(ofCategory, '', 'time').map((d) => d.id)).toEqual(['b', 'a']);
    expect(dishCards(ofCategory, '', 'name').map((d) => d.id)).toEqual(['b', 'a']);
    expect(dishCards(ofCategory, 'овсян', 'default').map((d) => d.id)).toEqual(['b']);
  });

  it('неизвестная категория — пусто, а не весь каталог (слаг устарел/категорию удалили)', () => {
    const list = [dish('a', 'Овсянка'), dish('b', 'Борщ', { category: 'СУПЫ' })];
    expect(dishesOfCategory(list, null)).toEqual([]);
  });

  it('модель карточки: время, продукты, картинка', () => {
    const card = toDishCard(dish('a', 'Овсянка', { imageUrl: 'https://x/y.png', ingredients: [{ ingredientId: '1' }, { ingredientId: '2' }] }));
    expect(card.imageUrl).toBe('https://x/y.png');
    expect(card.ingredients).toHaveLength(2);
    expect(card.cookMinutes).toBe(10);
  });
});