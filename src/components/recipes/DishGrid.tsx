import { RecipeCategoryArt, type RecipeArtKind } from './RecipeCategoryArt';
import DishCard, { type DishCardModel } from './DishCard';

export type DishGridSort = 'default' | 'name' | 'time' | 'products';

export const DISH_SORT_OPTIONS: { value: DishGridSort; label: string }[] = [
  { value: 'default', label: 'По умолчанию' },
  { value: 'name', label: 'По названию' },
  { value: 'time', label: 'Сначала быстрые' },
  { value: 'products', label: 'Меньше продуктов' },
];

/** Порядок блюд по выбранной сортировке; «По умолчанию» — порядок каталога. */
export function sortDishes<T extends DishCardModel>(dishes: T[], sort: DishGridSort): T[] {
  if (sort === 'default') return dishes;
  const list = [...dishes];
  if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  else if (sort === 'time') list.sort((a, b) => (a.cookMinutes ?? 0) - (b.cookMinutes ?? 0));
  else list.sort((a, b) => (a.ingredients?.length ?? 0) - (b.ingredients?.length ?? 0));
  return list;
}

/**
 * k1691 (срез 3, шаг 5): сетка карточек блюд (.rm-grid макета) с четырьмя состояниями
 * (skills/ux-ergonomics.md): загрузка / пусто / ошибка / данные.
 * Состояние всегда одно и всегда подписано: data-state + role=status|alert.
 */

/** k2536/k2537: пустое состояние сетки - отдельный компонент, чтобы у DishGrid не росла сложность. */
function DishGridEmpty({ searching, categoryName, art, onResetSearch, onCreate }: {
  searching?: boolean;
  categoryName?: string;
  art?: RecipeArtKind;
  onResetSearch?: () => void;
  onCreate?: () => void;
}) {
  const action = searching && onResetSearch
    ? (
      <button type="button" className="rm-primary" onClick={onResetSearch} data-testid="dish-grid-empty-reset">
        Сбросить поиск
      </button>
    )
    : onCreate
      ? (
        <button type="button" className="rm-primary" onClick={onCreate} data-testid="dish-grid-empty-create">
          {searching ? 'Создать блюдо' : 'Добавить блюдо'}
        </button>
      )
      : null;
  const text = searching
    ? 'Ничего не найдено по запросу.'
    : categoryName ? `В категории «${categoryName}» ещё нет блюд.` : 'Подходящих блюд не нашлось.';
  return (
    <div className="rm-grid-state" data-testid="dish-grid-empty" data-state="empty" role="status">
      <RecipeCategoryArt kind={art ?? 'bowl'} className="rm-state-art" />
      <b>{searching ? 'Ничего не найдено' : 'Пока пусто'}</b>
      <span className="rm-state-text">{text}</span>
      {/* k1699 п.4: действие есть у ЛЮБОГО пустого вида, а не только у поиска. */}
      {action}
    </div>
  );
}

export default function DishGrid({
  dishes, loading, error, onRetry, categoryName, returnCategory, returnTo, art, skeletonCount = 6,
  isSelected, onToggle, selecting, emptySearch = false, onResetSearch, onCreate, variant = 'grid',
  onToggleFavorite, emptyFavorites = false,
}: {
  dishes: DishCardModel[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  categoryName?: string;
  returnCategory?: string;
  /** k1736 (S3): адрес витрины для возврата — ?return= (режим + категория). */
  returnTo?: string;
  /** Иллюстрация-заместитель карточек (общая на категорию). */
  art?: RecipeArtKind;
  skeletonCount?: number;
  /** k1691 (срез 4, шаг 6): блюдо в корзине — кнопка «Выбрано» вместо «В поход». */
  isSelected?: (id: string) => boolean;
  /** Переключить выбор; без колбэка кнопки выбора в сетке нет. */
  onToggle?: (id: string) => void;
  /** Идёт отправка — кнопки выбора заблокированы. */
  selecting?: boolean;
  /**
   * k1736 (S4) / k2536: сетка пуста из-за ПОИСКА, а не потому, что пуста категория.
   * В поиске текст честно говорит про запрос, действие — «Сбросить поиск»
   * (onResetSearch) или, если колбэка нет, создание блюда (onCreate). Реально
   * пустая категория остаётся «Пока пусто / ещё нет блюд» с действием создания.
   */
  emptySearch?: boolean;
  /**
   * k2536: пустой ПОИСК — это не пустая категория. Кнопка «Сбросить поиск»
   * возвращает полный список категории; без колбэка остаётся прежняя подпись.
   */
  onResetSearch?: () => void;
  onCreate?: () => void;
  /**
   * k1736 (S2): режим «список» — одна колонка компактных строк вместо сетки карточек
   * (макеты: recipes-web.html:107 `.rowitem` 938×65, m-recipes.html:105 `.row` 362×68).
   */
  variant?: 'grid' | 'list';
  /** k2926: сердце карточки (без колбэка не рисуется). */
  onToggleFavorite?: (id: string) => void;
  /** k2926: пусто из-за фильтра «только любимые» — свой текст вместо «ничего не найдено». */
  emptyFavorites?: boolean;
}) {
  if (loading) {
    return (
      <div className="rm-grid" data-testid="dish-grid-loading" data-state="loading" aria-busy="true">
        <div className="rm-sr-only" role="status">Загрузка блюд…</div>
        {Array.from({ length: skeletonCount }, (_, i) => (
          <div key={i} className="rm-dish is-skeleton" aria-hidden="true">
            <span className="rm-dish-art"><RecipeCategoryArt kind={art ?? 'main'} /></span>
            <span className="rm-dish-body">
              <span className="rm-skel-line is-title" />
              <span className="rm-skel-line" />
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rm-grid-state" data-testid="dish-grid-error" data-state="error" role="alert">
        <b>Не удалось загрузить блюда</b>
        <span className="rm-state-text">{error}</span>
        {onRetry && (
          <button type="button" className="rm-primary" onClick={onRetry} data-testid="dish-grid-retry">
            Повторить
          </button>
        )}
      </div>
    );
  }

  if (dishes.length === 0) {
    if (emptyFavorites) {
      return (
        <div className="rm-grid-state" data-testid="dish-grid-empty-favorites" data-state="empty" role="status">
          <RecipeCategoryArt kind={art ?? 'bowl'} className="rm-state-art" />
          <b>Нет любимых блюд</b>
          <span className="rm-state-text">Отметьте блюдо сердцем в каталоге — и оно появится здесь.</span>
          {onResetSearch && (
            <button type="button" className="rm-primary" onClick={onResetSearch} data-testid="dish-grid-empty-reset">
              Показать все блюда
            </button>
          )}
        </div>
      );
    }
    return <DishGridEmpty searching={emptySearch} categoryName={categoryName} art={art} onResetSearch={onResetSearch} onCreate={onCreate} />;
  }


  return (
    <div
      className={variant === 'list' ? 'rm-grid rm-grid--list' : 'rm-grid'}
      data-testid="dish-grid"
      data-state="ready"
      data-variant={variant}
    >
      {dishes.map((dish) => (
        <DishCard
          key={dish.id}
          variant={variant === 'list' ? 'list' : 'card'}
          dish={dish}
          categoryName={categoryName}
          returnCategory={returnCategory}
          returnTo={returnTo}
          art={art}
          selected={isSelected ? isSelected(dish.id) : false}
          onToggle={onToggle}
          selecting={selecting}
          onToggleFavorite={onToggleFavorite}
        />
      ))}
    </div>
  );
}
