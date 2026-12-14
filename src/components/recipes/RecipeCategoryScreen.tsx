import { Search, X } from 'lucide-react';

import type { RecipeCategory } from '../../types';
import { dishesWord, humanizeCategory } from '../../utils/text';

import DishGrid, { DISH_SORT_OPTIONS, type DishGridSort } from './DishGrid';
import FavoriteFilterButton from './FavoriteFilterButton';
import RecipeCategoryRail from './RecipeCategoryRail';
import RecipeCategorySegment from './RecipeCategorySegment';
import type { DishCardModel } from './DishCard';
import { categorySlug } from './RecipeCategoryArt';

/**
 * k1691 (срез 3, шаг 5): экран категории → сетка блюд по .rm-back/.rm-label/.rm-search
 * макета recipes-market.css. Внутри категории: поиск и сортировка, сетка карточек,
 * «‹ Все категории» назад. Выбора блюд и корзины здесь нет — это следующий срез.
 */
export default function RecipeCategoryScreen({
  category, slug, dishes, query, onQuery, sort, onSort, total, loading, error, onRetry, onBack,
  isSelected, onToggle, selecting, view = 'tiles', categories = [], totalDishes = 0, returnTo,
  onCreate, favOnly = false, onToggleFav, favoriteCount, onToggleFavorite,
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
  /**
   * k1736 (S3): режим витрины. «рейка» — тот же экран категории, но категории
   * рейкой слева (.rm-layout/.rm-rail макета recipes-market.js railHtml), а
   * из хлебной «‹ Все категории» и заголовка категории эта колонка заменяет
   * навигацию: рейка и есть «все категории».
   */
  view?: 'tiles' | 'rail';
  /** Категории для рейки (только режим rail). */
  categories?: RecipeCategory[];
  /** Все блюда каталога — счётчик «Все» в рейке. */
  totalDishes?: number;
  /** k1736 (S3): адрес витрины для возврата из детали блюда (?return=). */
  returnTo?: string;
  /** k2536: «Добавить блюдо» из реально пустой категории (владеет витрина). */
  onCreate?: () => void;
  /** k2926: фильтр «только любимые» рядом с поиском (состояние живёт на витрине). */
  favOnly?: boolean;
  onToggleFav?: () => void;
  favoriteCount?: number;
  /** k2926: сердце на карточках блюд. */
  onToggleFavorite?: (id: string) => void;
}) {
  const name = category ? humanizeCategory(category.name) : 'Категория';
  const slugOf = category ? categorySlug(category) : slug;
  const rail = view === 'rail';
  /**
   * k1736 (S3, часть 2): сегмент-фильтр категорий под поиском — `.\.seg#cats`
   * m-recipes.html. Нужен там, где категория выбрана (здесь) и есть куда
   * переключиться: в рейке категории уже навигацией, в «плитках» — сегментом
   * (без него из категории в соседнюю вели только «‹ Все категории» и возврат).
   * Пока идёт поиск сегмент скрыт: поиск ищет внутри категории, и переключение
   * категории под «Найдено: N» сбрасывало бы запрос в никуда.
   */
  const showSegment = !rail && !query.trim() && categories.length > 0 && !loading && !error;

  return (
    <section
      className="rm-screen"
      data-testid={`recipe-category-screen-${slugOf}`}
      data-state={loading ? 'loading' : 'ready'}
    >
      {!rail && (
        <button type="button" className="rm-back" onClick={onBack} data-testid="recipe-category-back">
          ‹ Все категории
        </button>
      )}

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
        {onToggleFav && (
          <FavoriteFilterButton active={favOnly} count={favoriteCount} onToggle={onToggleFav} />
        )}
      </div>

      {showSegment && (
        <RecipeCategorySegment
          categories={categories}
          activeSlug={slugOf}
          view={view}
          totalDishes={totalDishes}
        />
      )}

      {rail ? (
        <div className="rm-layout" data-testid="market-rail-layout">
          <RecipeCategoryRail categories={categories} activeSlug={slugOf} totalDishes={totalDishes} />
          <div className="rm-rail-body">
            <DishGrid
              dishes={dishes}
              loading={loading}
              error={error}
              onRetry={onRetry}
              categoryName={category ? name : undefined}
              returnCategory={slugOf}
              returnTo={returnTo}
              isSelected={isSelected}
              onToggle={onToggle}
              selecting={selecting}
              /* k2536: поиск без совпадений ≠ пустая категория. */
              emptySearch={query.trim().length > 0 && !favOnly}
              emptyFavorites={favOnly && query.trim().length === 0}
              onToggleFavorite={onToggleFavorite}
              onResetSearch={favOnly ? () => { onQuery(''); onToggleFav?.(); } : () => onQuery('')}
              onCreate={onCreate}
            />
          </div>
        </div>
      ) : (
        <DishGrid
          dishes={dishes}
          loading={loading}
          error={error}
          onRetry={onRetry}
          categoryName={category ? name : undefined}
          returnCategory={slugOf}
          returnTo={returnTo}
          isSelected={isSelected}
          onToggle={onToggle}
          selecting={selecting}
          /* k2536: поиск без совпадений ≠ пустая категория. */
          emptySearch={query.trim().length > 0 && !favOnly}
          emptyFavorites={favOnly && query.trim().length === 0}
          onToggleFavorite={onToggleFavorite}
          onResetSearch={favOnly ? () => { onQuery(''); onToggleFav?.(); } : () => onQuery('')}
          onCreate={onCreate}
        />
      )}
    </section>
  );
}