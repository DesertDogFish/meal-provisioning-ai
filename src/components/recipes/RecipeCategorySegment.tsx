import { Link } from 'react-router-dom';

import type { RecipeCategory } from '../../types';
import { humanizeCategory } from '../../utils/text';
import { categorySegmentHref, type MarketView } from '../../utils/recipesMarketView';

import { categorySlug } from './RecipeCategoryArt';

/**
 * k1736 (S3, часть 2): сегмент-фильтр категорий — `.seg#cats` макета m-recipes.html.
 *
 * Разметка макета: «Все» + категории строчными, активная кнопка —
 * aria-selected="true" (в mobile-app.css: accent-quiet/accent), лента
 * прокручивается по горизонтали, если не помещается (scroll-snap на «.seg#cats»).
 *
 * Почему ссылки, а не кнопки: категория в этом продукте — экран с адресом
 * (?category=<slug>), как у плиток и рейки. Кнопка потеряла бы deep-link,
 * «открыть в новой вкладке» и «назад» браузера. Активная — aria-current="page",
 * а жирный вид даёт aria-selected="true": так сегмент читается и как табы
 * (скринридер), и как ссылки (навигация).
 *
 * На «Все» ссылка ведёт в тот же режим без категории — сегмент не сбрасывает
 * выбранный вид (плитки/рейка/список), т.к. режим живёт в ?view=.
 */
export default function RecipeCategorySegment({
  categories, activeSlug, view, totalDishes,
}: {
  categories: RecipeCategory[];
  /** Слаг текущей категории; null — «Все». */
  activeSlug: string | null;
  /** Режим витрины: попадает в адрес сегмента (?view=), кроме «списка». */
  view: MarketView;
  /** Счётчик «Все»: категория его не знает, витрина знает весь каталог. */
  totalDishes: number;
}) {
  const chip = (slug: string | null, label: string, count: number | null) => {
    const on = slug === activeSlug || (slug === null && activeSlug === null);
    return (
      <Link
        key={slug ?? 'all'}
        to={categorySegmentHref(view, slug)}
        role="tab"
        aria-selected={on}
        aria-current={on ? 'page' : undefined}
        className="seg-btn"
        data-testid={slug ? 'recipe-cat-chip-' + slug : 'recipe-cat-chip-all'}
        data-active={on ? 'true' : 'false'}
      >
        {label}
        {count !== null && <span className="seg-count">{count}</span>}
      </Link>
    );
  };

  return (
    <div
      className="seg seg--scroll rm-cats"
      role="tablist"
      aria-label="Категории блюд"
      data-testid="recipe-category-segment"
    >
      {chip(null, 'Все', totalDishes)}
      {categories.map((category) => {
        const slug = categorySlug(category);
        return chip(slug, humanizeCategory(category.name).toLowerCase(), category.dishCount ?? 0);
      })}
    </div>
  );
}
