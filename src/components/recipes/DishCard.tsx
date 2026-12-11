import { useState } from 'react';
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
 * Клик по карточке (и по «Подробнее») ведёт в деталь блюда /recipes?view=<id>&category=<slug>.
 *
 * k1691 (срез 4, шаг 6): у карточки ДВЕ кнопки действия, как в макете, —
 * «Подробнее» (карточка уходит в деталь) и «Выбрано»/«В поход» (выбор в корзину).
 * Две ссылки подряд внутри единого <Link> — вложенные интерактивные элементы
 * (невалидный HTML и двойной фокус), поэтому корень — контейнер, а «Подробнее» —
 * отдельная ссылка. Кнопка выбора НЕ перекрывает переход в деталь.
 *
 * k1691 (срез 5, шаг 9): картинка не загрузилась (битый URL, офлайн, 404) —
 * не битая иконка браузера, а иллюстрация макета плюс подпись «Фото недоступно».
 * Подпись поясняет, почему картинки нет, и озвучивается скринридером.
 */
export default function DishCard({
  dish, categoryName, art = 'main', returnCategory, selected = false, onToggle, selecting = false,
}: {
  dish: DishCardModel;
  /** Подпись категории: имя выбранной плитки (плитка знает своё имя даже в fallback). */
  categoryName?: string;
  /** Иллюстрация-заместитель, пока у блюда нет картинки. */
  art?: RecipeArtKind;
  /** Слаг категории для возврата из детали (?category=). */
  returnCategory?: string;
  /** Блюдо в корзине. */
  selected?: boolean;
  /** Переключить выбор (без колбэка кнопка не рендерится — старый вид макета списка). */
  onToggle?: (id: string) => void;
  /** Идёт отправка: двойной клик не должен слать вторую пачку. */
  selecting?: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const time = dish.cookMinutes === 0 ? 'без готовки' : dish.cookMinutes ? `${dish.cookMinutes} мин` : null;
  const products = dish.ingredients?.length ?? 0;
  const category = categoryName ?? dish.categoryName ?? dish.category ?? '';
  const meta = [category ? category.toLowerCase() : 'без категории', time, `${products} ${productsWord(products)}`]
    .filter(Boolean)
    .join(' · ');
  const to = `/recipes?view=${encodeURIComponent(String(dish.id))}`
    + (returnCategory ? `&category=${encodeURIComponent(returnCategory)}` : '');
  const hasImage = Boolean(dish.imageUrl) && !imageFailed;
  const imageFailedNow = Boolean(dish.imageUrl) && imageFailed;

  return (
    <div
      className={`rm-dish${selected ? ' is-selected' : ''}`}
      data-testid={`dish-card-${dish.id}`}
      data-art={art}
      data-selected={selected ? 'true' : 'false'}
    >
      <Link to={to} className="rm-dish-art" aria-label={`Подробнее о блюде «${dish.name}»`}>
        {hasImage ? (
          // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- onError, не клик
          <img
            src={dish.imageUrl as string}
            alt=""
            loading="lazy"
            onError={() => setImageFailed(true)}
            data-testid={`dish-card-image-${dish.id}`}
          />
        ) : (
          <span className="rm-dish-art-fallback" data-testid={`dish-card-art-${dish.id}`}>
            <RecipeCategoryArt kind={art} />
            {imageFailedNow && (
              <small className="rm-dish-art-note">Фото недоступно</small>
            )}
          </span>
        )}
      </Link>
      <div className="rm-dish-body">
        <Link to={to} className="rm-dish-name" data-testid={`dish-card-name-${dish.id}`}>{dish.name}</Link>
        <span className="rm-dish-meta">{meta}</span>
        <span className="rm-dish-acts">
          <Link to={to} className="rm-dish-act">Подробнее</Link>
          {onToggle && (
            <button
              type="button"
              className={`rm-dish-act rm-dish-select${selected ? ' is-on' : ''}`}
              aria-pressed={selected}
              disabled={selecting}
              onClick={() => onToggle(String(dish.id))}
              data-testid={`dish-select-${dish.id}`}
            >
              {selected ? 'Выбрано' : 'В поход'}
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
