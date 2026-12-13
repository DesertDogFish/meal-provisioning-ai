import type { ReactElement } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { RecipeCategory } from '../../types';

import DishGrid from './DishGrid';
import RecipeCategoriesScreen from './RecipeCategoriesScreen';
import RecipeCategoryScreen from './RecipeCategoryScreen';

/** k1691 срез 3: семь категорий данных (mockRecipeCategories.ts / V51) + пустая восьмая. */
const categories: RecipeCategory[] = [
  { id: 1, name: 'КАШИ', imageUrl: null, dishCount: 3 },
  { id: 2, name: 'СУПЫ', imageUrl: null, dishCount: 2 },
  { id: 3, name: 'ВТОРОЕ', imageUrl: null, dishCount: 3 },
  { id: 4, name: 'ВЫПЕЧКА', imageUrl: null, dishCount: 1 },
  { id: 5, name: 'ПЕРЕКУСЫ', imageUrl: null, dishCount: 1 },
  { id: 6, name: 'НАПИТКИ', imageUrl: null, dishCount: 1 },
  { id: 7, name: 'БУТЕРБРОДЫ', imageUrl: null, dishCount: 1 },
  { id: 8, name: 'ДЕСЕРТЫ', imageUrl: null, dishCount: 0 },
];

const dish = (id: string, name: string, cookMinutes: number, products: number) => ({
  id, name, cookMinutes, category: 'КАШИ', categoryName: 'КАШИ',
  ingredients: Array.from({ length: products }, (_, i) => ({ ingredientId: String(i), amount: 1 })),
});

const categoriesProps = {
  categories, query: '', onQuery: vi.fn(), matches: [] as never[], totalDishes: 12,
};

describe('RecipeCategoriesScreen — шаг 4: hero, поиск, плитки', () => {
  it('семь плиток по data-testid макета, счётчики и пустая категория «Пока пусто»', () => {
    render(<MemoryRouter><RecipeCategoriesScreen {...categoriesProps} /></MemoryRouter>);
    expect(screen.getByTestId('recipe-categories')).toBeTruthy();
    for (const slug of ['kashi', 'soups', 'main', 'baking', 'snacks', 'drinks', 'sandwiches']) {
      expect(screen.getByTestId(`recipe-category-${slug}`)).toBeTruthy();
    }
    expect(screen.getByTestId('recipe-category-kashi').getAttribute('href')).toBe('/recipes?category=kashi');
    expect(screen.getByTestId('recipe-category-count-kashi').textContent).toBe('3 блюда');
    const empty = screen.getByTestId('recipe-category-deserty');
    expect(empty.getAttribute('data-empty')).toBe('true');
    expect(screen.getByTestId('recipe-category-count-deserty').textContent).toBe('Пока пусто');
    expect(screen.getByTestId('recipe-categories-summary').textContent).toBe('8 категорий · 12 блюд');
  });

  it('поиск: ввод и очистка отдают значение', () => {
    const onQuery = vi.fn();
    render(<MemoryRouter><RecipeCategoriesScreen {...categoriesProps} query="суп" onQuery={onQuery} /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Найти блюдо'), { target: { value: 'каша' } });
    expect(onQuery).toHaveBeenCalledWith('каша');
    expect(screen.getByTestId('dish-grid-empty')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Очистить поиск'));
    expect(onQuery).toHaveBeenLastCalledWith('');
  });

  it('состояния: загрузка скелетонами и ошибка с повтором', () => {
    const { rerender } = render(<MemoryRouter><RecipeCategoriesScreen {...categoriesProps} loading /></MemoryRouter>);
    expect(screen.getByTestId('recipe-categories-loading')).toBeTruthy();
    const onRetry = vi.fn();
    rerender(<MemoryRouter><RecipeCategoriesScreen {...categoriesProps} error="Сеть недоступна" onRetry={onRetry} /></MemoryRouter>);
    expect(screen.getByTestId('recipe-categories-error')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('ошибка загрузки картинки категории не оставляет битую <img>', () => {
    const withImage: RecipeCategory[] = [{ id: 1, name: 'КАШИ', imageUrl: 'https://broken/x.png', dishCount: 1 }];
    render(<MemoryRouter><RecipeCategoriesScreen {...categoriesProps} categories={withImage} totalDishes={1} /></MemoryRouter>);
    const img = screen.getByTestId('recipe-category-image-kashi');
    fireEvent.error(img);
    expect(screen.queryByTestId('recipe-category-image-kashi')).toBeNull();
  });
});

describe('RecipeCategoryScreen — шаг 5: сетка категории', () => {
  const props = {
    category: categories[0], slug: 'kashi',
    dishes: [dish('r2', 'Манная каша с джемом', 12, 3), dish('r1', 'Овсянка с сухофруктами', 10, 4), dish('r3', 'Гречневая каша молочная', 20, 3)],
    query: '', onQuery: vi.fn(), sort: 'default' as const, onSort: vi.fn(), total: 3, onBack: vi.fn(),
  };

  it('карточки: название, категория, время, продукты; клик ведёт в деталь блюда', () => {
    render(<MemoryRouter><RecipeCategoryScreen {...props} /></MemoryRouter>);
    const card = screen.getByTestId('dish-card-r1');
    expect(card.textContent).toContain('Овсянка с сухофруктами');
    expect(card.textContent).toContain('каши · 10 мин · 4 продукта');
    // k1691 срез 4: карточка — контейнер с двумя действиями, переход в деталь
    // ведёт ссылка «Подробнее» (а не корень карточки).
    // k1736 (S3): ?view= остаётся id блюда, адрес возврата в витрину — ?return=.
    expect(screen.getByTestId('dish-card-name-r1').getAttribute('href'))
      .toBe('/recipes?view=r1&return=%2Frecipes%3Fview%3Dtiles%26category%3Dkashi');
    expect(card.querySelector('a.rm-dish-act')?.getAttribute('href'))
      .toBe('/recipes?view=r1&return=%2Frecipes%3Fview%3Dtiles%26category%3Dkashi');
    expect(screen.getAllByTestId(/^dish-card-r\d+$/)).toHaveLength(3);
    expect(screen.getByTestId('dish-grid')).toBeTruthy();
    expect(screen.getByTestId('recipe-category-screen-kashi')).toBeTruthy();
  });

  it('«без готовки» вместо нулевого времени', () => {
    render(<MemoryRouter><RecipeCategoryScreen {...props} dishes={[dish('r9', 'Орехи', 0, 2)]} total={1} /></MemoryRouter>);
    expect(screen.getByTestId('dish-card-r9').textContent).toContain('без готовки · 2 продукта');
  });

  it('поиск и сортировка внутри категории отдают значение', () => {
    const onQuery = vi.fn(); const onSort = vi.fn();
    render(<MemoryRouter><RecipeCategoryScreen {...props} onQuery={onQuery} onSort={onSort} /></MemoryRouter>);
    fireEvent.change(screen.getByTestId('dish-search'), { target: { value: 'манн' } });
    expect(onQuery).toHaveBeenCalledWith('манн');
    fireEvent.change(screen.getByTestId('dish-sort'), { target: { value: 'time' } });
    expect(onSort).toHaveBeenCalledWith('time');
  });

  it('пустая категория — «Пока пусто», а не сетка-пустышка', () => {
    render(<MemoryRouter><RecipeCategoryScreen {...props} dishes={[]} total={0} /></MemoryRouter>);
    const empty = screen.getByTestId('dish-grid-empty');
    expect(empty.textContent).toContain('Пока пусто');
    expect(empty.textContent).toContain('«Каши»');
  });

  it('слаг устарел (категории нет) — «Пока пусто», каталог целиком не показываем', () => {
    render(<MemoryRouter><RecipeCategoryScreen {...props} category={null} slug="gone" dishes={[]} total={0} /></MemoryRouter>);
    expect(screen.getByTestId('recipe-category-screen-gone')).toBeTruthy();
    expect(screen.getByTestId('dish-grid-empty').textContent).toContain('Пока пусто');
    expect(screen.queryByTestId('dish-grid')).toBeNull();
  });

  it('ошибка внутри категории и повтор', () => {
    const onRetry = vi.fn();
    render(<MemoryRouter><RecipeCategoryScreen {...props} dishes={[]} error="Не удалось загрузить рецепты" onRetry={onRetry} /></MemoryRouter>);
    expect(screen.getByTestId('dish-grid-error').textContent).toContain('Не удалось загрузить рецепты');
    fireEvent.click(screen.getByTestId('dish-grid-retry'));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('DishGrid — четыре состояния', () => {
  const wrap = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);
  it('loading / empty / error / ready взаимоисключающие', () => {
    const base = { dishes: [] as never[] };
    const { rerender } = wrap(<DishGrid {...base} loading />);
    expect(screen.getByTestId('dish-grid-loading').getAttribute('data-state')).toBe('loading');
    expect(screen.queryByTestId('dish-grid-empty')).toBeNull();
    rerender(<MemoryRouter><DishGrid {...base} /></MemoryRouter>);
    expect(screen.getByTestId('dish-grid-empty').getAttribute('data-state')).toBe('empty');
    expect(screen.queryByTestId('dish-grid-empty-create'), 'без onCreate нет мёртвой кнопки').toBeNull();
    // k1699 п.4: с onCreate пустое состояние даёт основное действие
    rerender(<MemoryRouter><DishGrid {...base} onCreate={() => {}} /></MemoryRouter>);
    expect(screen.getByTestId('dish-grid-empty-create')).toBeTruthy();
    rerender(<MemoryRouter><DishGrid {...base} error="boom" /></MemoryRouter>);
    expect(screen.getByTestId('dish-grid-error').getAttribute('data-state')).toBe('error');
    expect(screen.queryByRole('button', { name: 'Повторить' })).toBeNull();
    rerender(<MemoryRouter><DishGrid dishes={[{ id: 'x', name: 'Чай', ingredients: [] }]} /></MemoryRouter>);
    expect(screen.getByTestId('dish-grid').getAttribute('data-state')).toBe('ready');
  });
  it('k2112: походное блюдо подписано «Имя (поход)» в сетке', () => {
    render(<MemoryRouter><DishGrid dishes={[{ id: 't1', name: 'Овсяная каша', isTrip: true, ingredients: [] } as never]} /></MemoryRouter>);
    expect(screen.getByTestId('dish-card-name-t1').textContent).toBe('Овсяная каша (поход)');
  });

});

/**
 * k2536 (находка пробы k2220): пустой ПОИСК в непустой категории не должен
 * выдавать себя за пустую категорию. Различаем два пустых состояния:
 * поиск без совпадений (текст про запрос + «Сбросить поиск») и реально пустую
 * категорию («ещё нет блюд» + «Добавить блюдо»).
 */
describe('k2536: пустой поиск в категории не врёт про отсутствие блюд', () => {
  const onQuery = vi.fn();
  const onSort = vi.fn();
  const onBack = vi.fn();
  const categoryProps = {
    category: categories[0], slug: 'kashi', sort: 'default' as const, onSort, onBack,
  };

  it('поиск без совпадений: честный текст и кнопка «Сбросить поиск»', () => {
    render(<MemoryRouter>
      <RecipeCategoryScreen
        {...categoryProps}
        /* Сетка получает уже отфильтрованный список: в категории 16 блюд,
           но по запросу не совпало ни одного. */
        dishes={[]}
        query="zzz-нет-такого"
        onQuery={onQuery}
        total={16}
      />
    </MemoryRouter>);
    const empty = screen.getByTestId('dish-grid-empty');
    expect(empty.textContent).toContain('Ничего не найдено по запросу');
    expect(empty.textContent).not.toContain('ещё нет блюд');
    const reset = screen.getByTestId('dish-grid-empty-reset');
    expect(reset.textContent).toBe('Сбросить поиск');
    fireEvent.click(reset);
    expect(onQuery).toHaveBeenCalledWith('');
  });

  it('реально пустая категория: «ещё нет блюд» и действие создать, без сброса', () => {
    render(<MemoryRouter>
      <RecipeCategoryScreen
        {...categoryProps}
        dishes={[]}
        query=""
        onQuery={onQuery}
        total={0}
        onCreate={() => {}}
      />
    </MemoryRouter>);
    const empty = screen.getByTestId('dish-grid-empty');
    expect(empty.textContent).toContain('В категории «Каши» ещё нет блюд');
    expect(empty.textContent).not.toContain('Ничего не найдено по запросу');
    expect(screen.getByTestId('dish-grid-empty-create')).toBeTruthy();
    expect(screen.queryByTestId('dish-grid-empty-reset')).toBeNull();
  });
});