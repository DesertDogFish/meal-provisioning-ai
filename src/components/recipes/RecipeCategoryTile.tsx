import { useState } from 'react';
import { Link } from 'react-router-dom';

import type { RecipeCategory } from '../../types';
import { dishesWord, humanizeCategory } from '../../utils/text';

import { RecipeCategoryArt, categoryArt, categorySlug, categoryTone } from './RecipeCategoryArt';

/**
 * k1691 (срез 3, шаг 4): плитка категории по provisions/design-lab/recipes-market.css (.rm-cat).
 * Картинка категории (imageUrl) → при отсутствии/ошибке загрузки иллюстрация макета
 * (с подписью «Фото недоступно», если картинка была, но не пришла).
 * Пустая категория — не битая плитка: плитка на месте, подпись «Пока пусто», ссылка ведёт
 * в сетку категории, где то же состояние описано словами («Пока пусто»).
 */
export default function RecipeCategoryTile({ category }: { category: RecipeCategory }) {
  const slug = categorySlug(category);
  const count = category.dishCount ?? 0;
  const empty = count === 0;
  const [imageFailed, setImageFailed] = useState(false);
  const label = humanizeCategory(category.name);

  return (
    <Link
      to={`/recipes?category=${encodeURIComponent(slug)}`}
      className={empty ? 'rm-cat is-empty' : 'rm-cat'}
      data-testid={`recipe-category-${slug}`}
      data-tone={categoryTone(category)}
      data-empty={empty ? 'true' : 'false'}
      aria-label={`${label}: ${empty ? 'Пока пусто' : `${count} ${dishesWord(count)}`}`}
    >
      <span className="rm-cat-art">
        {category.imageUrl && !imageFailed ? (
          // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- onError, не клик
          <img
            src={category.imageUrl}
            alt=""
            loading="lazy"
            onError={() => setImageFailed(true)}
            data-testid={`recipe-category-image-${slug}`}
          />
        ) : (
          <span className="rm-cat-art-fallback">
            <RecipeCategoryArt kind={categoryArt(category)} />
            {/* k1691 (срез 5, шаг 9): битая картинка подписана, а не молчит. */}
            {category.imageUrl && imageFailed && (
              <small className="rm-cat-art-note">Фото недоступно</small>
            )}
          </span>
        )}
      </span>
      <span className="rm-cat-name">{label}</span>
      <span className="rm-cat-meta" data-testid={`recipe-category-count-${slug}`}>
        {empty ? 'Пока пусто' : `${count} ${dishesWord(count)}`}
      </span>
    </Link>
  );
}
