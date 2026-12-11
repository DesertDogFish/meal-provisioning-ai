import { Link } from 'react-router-dom';

import type { RecipeCategory } from '../../types';
import { humanizeCategory } from '../../utils/text';

import { RecipeCategoryArt, categoryArt, categorySlug, categoryTone } from './RecipeCategoryArt';

/**
 * k1736 (S3): рейка категорий — сегмент-фильтр витрины.
 *
 * Макет: recipes-market.js railHtml() — «Все» + все категории кнопками
 * .rm-rail-item с aria-pressed (активная: --accent-quiet + рамка), у каждой
 * категории иллюстрация .rm-rail-item svg (26×24). На десктопе это колонка
 * 160 px слева (.rm-layout), на телефоне — горизонтальная лента с прокруткой
 * (body[data-rm-view=mobile] .rm-rail).
 *
 * Навигация — ссылки, как у плиток: одна категория — один адрес, и ссылка
 * открывается в новой вкладке. Режим сохраняется (?view=rail); «Все» — тот же
 * экран без категории.
 * Счётчик блюд: макет его не рисует, но в каталоге с пустыми категориями без
 * него «Пока пусто» узнаётся только переходом.
 */
export default function RecipeCategoryRail({
  categories, activeSlug, totalDishes,
}: {
  categories: RecipeCategory[];
  /** Слаг выбранной категории; null — «Все». */
  activeSlug: string | null;
  totalDishes: number;
}) {
  return (
    <nav className="rm-rail" aria-label="Категории блюд" data-testid="market-category-rail">
      <Link
        to="/recipes?view=rail"
        className="rm-rail-item"
        aria-current={activeSlug === null ? 'true' : undefined}
        data-active={activeSlug === null ? 'true' : 'false'}
        data-cat="all"
        data-testid="market-rail-all"
      >
        <span className="rm-rail-name">Все <span className="rm-rail-count">{totalDishes}</span></span>
      </Link>
      {categories.map((category) => {
        const slug = categorySlug(category);
        return (
          <Link
            key={category.id}
            to={'/recipes?view=rail&category=' + encodeURIComponent(slug)}
            className="rm-rail-item"
            aria-current={activeSlug === slug ? 'true' : undefined}
            data-active={activeSlug === slug ? 'true' : 'false'}
            data-cat={slug}
            data-tone={categoryTone(category)}
            data-testid={'market-rail-' + slug}
          >
            <span className="rm-rail-art" aria-hidden="true">
              <RecipeCategoryArt kind={categoryArt(category)} />
            </span>
            <span className="rm-rail-name">
              {humanizeCategory(category.name)}
              <span className="rm-rail-count">{category.dishCount ?? 0}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
