import { Search, X } from 'lucide-react';

import type { RecipeCategory } from '../../types';
import { dishesWord, humanizeCategory } from '../../utils/text';

import DishGrid, { DISH_SORT_OPTIONS, type DishGridSort } from './DishGrid';
import type { DishCardModel } from './DishCard';
import { categorySlug } from './RecipeCategoryArt';

/**
 * k1691 (срез 3, шаг 5): экран категории → сетка блюд по .rm-back/.rm-label/.rm-search
 * макета recipes-market.css. Внутри категории: поиск и сортировка, сетка карточек,
 * «‹ Все категории» назад. Выбора блюд и корзины здесь нет — это следующий срез.
 */
export default function RecipeCategoryScreen({
  category, slug, dishes, query, onQuery, sort, onSort, total, loading, error, onRetry, onBack,
  isSelected, onToggle, selecting,
}: {
  category: RecipeCategory | null;
  /** Слаг категории для data-testid (совпадает с плиткой, из которой пришли). */
  slug: string;
  dishes: DishCardModel[];
  query: string;
  onQuery: (value: string) => void;
  sort: DishGridSort;
  onSort: (value: DishGridSort) => void;
  /** Всего блюд в категории (до поиска) — для подписи заголовка. */
  total: number;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onBack: () => void;
  /** k1691 (срез 4): выбор блюд — состояние живёт выше, экран только рисует. */
  isSelected?: (id: string) => boolean;
  onToggle?: (id: string) => void;
  selecting?: boolean;
}) {
  const name = category ? humanizeCategory(category.name) : 'Категория';
  const slugOf = category ? categorySlug(category) : slug;

  return (
    <section
      className="rm-screen"
      data-testid={`recipe-category-screen-${slugOf}`}
      data-state={loading ? 'loading' : 'ready'}
    >
      <button type="button" className="rm-back" onClick={onBack} data-testid="recipe-category-back">
        ‹ Все категории
      </button>

      <div className="rm-label rm-label-row">
        <span>
          {name}
          {!loading && <span className="rm-label-count"> · {total} {dishesWord(total)}</span>}
        </span>
        <label className="rm-sort">
          <span className="rm-sr-only">Сортировка блюд</span>
          <select
            value={sort}
            onChange={(e) => onSort(e.target.value as DishGridSort)}
            data-testid="dish-sort"
          >
            {DISH_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="rm-search">
        <Search size={18} aria-hidden />
        <input
          className="rm-search-input"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Найти блюдо в категории…"
          aria-label="Найти блюдо в категории"
          type="search"
          data-testid="dish-search"
        />
        {query && (
          <button type="button" className="rm-search-clear" onClick={() => onQuery('')} aria-label="Очистить поиск">
            <X size={16} aria-hidden />
          </button>
        )}
      </div>

      <DishGrid
        dishes={dishes}
        loading={loading}
        error={error}
        onRetry={onRetry}
        categoryName={category ? name : undefined}
        returnCategory={slugOf}
        isSelected={isSelected}
        onToggle={onToggle}
        selecting={selecting}
      />
    </section>
  );
}