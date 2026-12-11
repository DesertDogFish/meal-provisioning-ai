import { Link } from 'react-router-dom';

import type { Recipe } from '../../types';
import { productsWord } from '../../utils/text';

import { RecipeCategoryArt, type RecipeArtKind } from './RecipeCategoryArt';

/** Карточка блюда в сетке категории (модель из useRecipesPage.Recipe). */
export type DishCardModel = Pick<
  Recipe,
  'id' | 'name' | 'cookMinutes' | 'category' | 'categoryName' | 'imageUrl' | 'ingredients'
>;

/**
 * k1691 (срез 3, шаг 5): карточка блюда по .rm-dish макета recipes-market.css.
 * Клик по карточке (и по «Подробнее») ведёт в деталь блюда /recipes?view=<id>&category=<slug>;
 * кнопки выбора/корзины здесь НЕ живут — это следующий срез (шаг 6).
 */
export default function DishCard({
  dish, categoryName, art = 'main', returnCategory,
}: {
  dish: DishCardModel;
  /** Подпись категории: имя выбранной плитки (плитка знает своё имя даже в fallback). */
  categoryName?: string;
  /** Иллюстрация-заместитель, пока у блюда нет картинки. */
  art?: RecipeArtKind;
  /** Слаг категории для возврата из детали (?category=). */
  returnCategory?: string;
}) {
  const time = dish.cookMinutes === 0 ? 'без готовки' : dish.cookMinutes ? `${dish.cookMinutes} мин` : null;
  const products = dish.ingredients?.length ?? 0;
  const category = categoryName ?? dish.categoryName ?? dish.category ?? '';
  const meta = [category ? category.toLowerCase() : 'без категории', time, `${products} ${productsWord(products)}`]
    .filter(Boolean)
    .join(' · ');
  const to = `/recipes?view=${encodeURIComponent(String(dish.id))}`
    + (returnCategory ? `&category=${encodeURIComponent(returnCategory)}` : '');

  return (
    <Link to={to} className="rm-dish" data-testid={`dish-card-${dish.id}`} data-art={art}>
      <span className="rm-dish-art">
        {dish.imageUrl ? (
          <img src={dish.imageUrl} alt="" loading="lazy" data-testid={`dish-card-image-${dish.id}`} />
        ) : (
          <RecipeCategoryArt kind={art} />
        )}
      </span>
      <span className="rm-dish-body">
        <span className="rm-dish-name">{dish.name}</span>
        <span className="rm-dish-meta">{meta}</span>
        <span className="rm-dish-acts">
          <span className="rm-dish-act">Подробнее</span>
        </span>
      </span>
    </Link>
  );
}
