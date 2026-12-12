import { dishesWord } from '../../utils/text';

import type { DishCardModel } from './DishCard';

/**
 * k1691 (срез 4, шаг 6): липкая панель выбора по .rm-basket макета
 * (recipes-market.css): «Выбрано N блюд» + «Сбросить» + «Добавить в поход».
 *
 * Как в макете, панель видна только при выборе (is-on): она фиксирована внизу
 * (на mobile — над доком) и не едет с контентом. Пустой выбор не остаётся
 * немым: рядом живёт <div aria-live>, он озвучивает подсказку «выберите блюдо»,
 * когда корзина опустела (сброс, успешная отправка).
 */
export default function RecipeBasket({
  selected, onClear, onOpen, disabled, liveText,
}: {
  /** Выбранные блюда в порядке отметки. */
  selected: DishCardModel[];
  onClear: () => void;
  onOpen: () => void;
  disabled?: boolean;
  /** Текст для aria-live (пусто → подсказка). */
  liveText: string;
}) {
  const count = selected.length;
  const on = count > 0;

  return (
    <>
      <div
        className="rm-sr-only"
        role="status"
        aria-live="polite"
        data-testid="recipe-basket-live"
      >
        {liveText}
      </div>

      <div
        className={`rm-basket${on ? ' is-on' : ''}`}
        data-testid="recipe-basket"
        data-state={on ? 'ready' : 'empty'}
        hidden={!on}
      >
        <span className="rm-basket-count" data-testid="recipe-basket-count">
          {on ? (
            <>
              Выбрано <b>{count}</b> {dishesWord(count)}
            </>
          ) : 'Ничего не выбрано'}
        </span>
        {on && (
          <>
            <button
              type="button"
              className="rm-basket-clear"
              onClick={onClear}
              data-testid="recipe-basket-clear"
            >
              Сбросить
            </button>
            <button
              type="button"
              className="rm-basket-go"
              onClick={onOpen}
              disabled={disabled}
              data-testid="recipe-basket-go"
            >
              {/* k1736 (S4): макет — кнопка корзины «В поход» (recipes-market.js:193
                  .rm-basket-go). Длинная «Добавить в поход» — подпись модалки,
                  а не кнопки. */}
              В поход
            </button>
          </>
        )}
      </div>
    </>
  );
}
