import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';

import type { Recipe } from '../../types';
import { mediaUrl } from '../../utils/mediaUrl';
import { dishDetailHref, marketReturnHref } from '../../utils/recipesMarketView';
import { productsWord } from '../../utils/text';

import { RecipeCategoryArt, type RecipeArtKind } from './RecipeCategoryArt';

/**
 * Карточка блюда в сетке категории (модель из useRecipesPage.Recipe).
 * k1693: `imageAssetId` — картинка из БД (её видит каждый); `imageUrl` —
 * ссылка-источник, которую бэкенд отдаёт только админу (ADR 17).
 */
export type DishCardModel = Pick<
  Recipe,
  'id' | 'name' | 'cookMinutes' | 'category' | 'categoryName' | 'imageUrl' | 'ingredients' | 'isTrip'
> & {
  imageAssetId?: number | null;
  /** k2926: блюдо в любимых — сердце залито (истина из каталога/очереди синка). */
  favorite?: boolean;
};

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
  dish, categoryName, art = 'main', returnCategory, returnTo, selected = false, onToggle, selecting = false,
  variant = 'card', onToggleFavorite,
}: {
  dish: DishCardModel;
  /** Подпись категории: имя выбранной плитки (плитка знает своё имя даже в fallback). */
  categoryName?: string;
  /** Иллюстрация-заместитель, пока у блюда нет картинки. */
  art?: RecipeArtKind;
  /** Слаг категории для возврата из детали (?category=). */
  returnCategory?: string;
  /** k1736 (S3): полный адрес витрины для возврата (режим + категория) — ?return=. */
  returnTo?: string;
  /** Блюдо в корзине. */
  selected?: boolean;
  /** Переключить выбор (без колбэка кнопка не рендерится — старый вид макета списка). */
  onToggle?: (id: string) => void;
  /** Идёт отправка: двойной клик не должен слать вторую пачку. */
  selecting?: boolean;
  /**
   * k1736 (S2): карточка (сетка плиток/рейки) или компактная СТРОКА режима «список».
   * В макетах «список» — одна колонка строк: recipes-web.html:107 (`.rowitem`,
   * 938×65, бейдж времени, шеврон) и m-recipes.html:105 (`.row` в `.card`, 362×68).
   */
  variant?: 'card' | 'list';
  /**
   * k2926: пометить/снять «любимое». Без колбэка сердце не рисуется (карточка
   * остаётся чистой там, где отметка не нужна, — например в корзине).
   */
  onToggleFavorite?: (id: string) => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const time = dish.cookMinutes === 0 ? 'без готовки' : dish.cookMinutes ? `${dish.cookMinutes} мин` : null;
  const products = dish.ingredients?.length ?? 0;
  const category = categoryName ?? dish.categoryName ?? dish.category ?? '';
  const meta = [category ? category.toLowerCase() : 'без категории', time, `${products} ${productsWord(products)}`]
    .filter(Boolean)
    .join(' · ');
  // k1736 (S3): ?view= — id блюда (контракт k1691/k1693), «куда вернуться» — ?return=.
  const to = dishDetailHref(String(dish.id), returnTo ?? (returnCategory ? marketReturnHref('tiles', returnCategory) : null));
  // k1693: ассет из БД приоритетнее ссылки-источника (ссылку видит только админ).
  const imageSrc = mediaUrl(dish.imageAssetId) ?? (dish.imageUrl?.trim() ? dish.imageUrl.trim() : null);
  const hasImage = Boolean(imageSrc) && !imageFailed;
  const imageFailedNow = Boolean(imageSrc) && imageFailed;
  const favorite = dish.favorite === true;
  /**
   * k2926: сердце карточки. Одна и та же кнопка в обоих вариантах (карточка и
   * строка списка): aria-pressed передаёт состояние, заливка иконки — глазам.
   * Клик не должен открывать деталь блюда, поэтому событие гасится.
   */
  const favoriteButton = (where: 'card' | 'row') => (onToggleFavorite ? (
    <button
      type="button"
      className={`rf-heart rf-heart--${where}${favorite ? ' is-on' : ''}`}
      aria-pressed={favorite}
      aria-label={favorite ? `Убрать «${dish.name}» из любимых` : `Добавить «${dish.name}» в любимые`}
      data-testid={`dish-fav-${dish.id}`}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onToggleFavorite(String(dish.id)); }}
    >
      <Heart size={16} aria-hidden fill={favorite ? 'currentColor' : 'none'} />
    </button>
  ) : null);

  /* k1736 (S2): строка «списка» — та же модель, другой слепок (макет: .rowitem /
     .row). Картинка в строке не нужна: макет её не рисует, а 150px-арт растягивал
     строку до 281px на телефоне. Остаются имя, мета и бейдж времени справа. */
  if (variant === 'list') {
    return (
      <div
        className={`rm-dish-row${selected ? ' is-selected' : ''}`}
        data-testid={`dish-card-${dish.id}`}
        data-variant="list"
        data-selected={selected ? 'true' : 'false'}
      >
        <Link to={to} className="rm-dish-row-main" aria-label={`Подробнее о блюде «${dish.name}»`}>
          <span className="rm-dish-row-name" data-testid={`dish-card-name-${dish.id}`}>{dish.name}{dish.isTrip ? ' (поход)' : ''}</span>
          <small className="rm-dish-row-meta">{meta}</small>
        </Link>
        {time && <span className="rm-dish-row-badge">{time}</span>}
        <span className="rm-dish-row-acts">
          {favoriteButton('row')}
          {onToggle && (
            <button
              type="button"
              className={`rm-dish-row-select${selected ? ' is-on' : ''}`}
              aria-pressed={selected}
              disabled={selecting}
              onClick={() => onToggle(String(dish.id))}
              data-testid={`dish-select-${dish.id}`}
            >
              {selected ? 'Выбрано' : 'В поход'}
            </button>
          )}
          <Link to={to} className="rm-dish-row-chev" aria-hidden tabIndex={-1}>›</Link>
        </span>
      </div>
    );
  }

  return (
    <div
      className={`rm-dish${selected ? ' is-selected' : ''}`}
      data-testid={`dish-card-${dish.id}`}
      data-art={art}
      data-variant="card"
      data-selected={selected ? 'true' : 'false'}
    >
      {favoriteButton('card')}
      <Link to={to} className="rm-dish-art" aria-label={`Подробнее о блюде «${dish.name}»`}>
        {hasImage ? (
          // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions -- onError, не клик
          <img
            src={imageSrc as string}
            alt=""
            loading="lazy"
            onError={() => setImageFailed(true)}
            data-testid={`dish-card-image-${dish.id}`}
            data-source={mediaUrl(dish.imageAssetId) ? 'asset' : 'url'}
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
        <Link to={to} className="rm-dish-name" data-testid={`dish-card-name-${dish.id}`}>{dish.name}{dish.isTrip ? ' (поход)' : ''}</Link>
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
