import { Heart } from 'lucide-react';

/**
 * k2926: сердце-фильтр рядом с поиском блюда. Одна кнопка на все места поиска
 * (витрина, категория, модалка «Добавить блюдо»): активное состояние читается
 * и глазами (заливка), и скринридером (aria-pressed).
 *
 * Цвет — всегда --danger (сердце = личное избранное), не --accent: янтарь
 * означает действие, а не выбор. Счётчик показывает, сколько любимых есть.
 */
export default function FavoriteFilterButton({
  active, count, onToggle, className,
}: {
  active: boolean;
  count?: number;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`rf-filter${active ? ' is-on' : ''}${className ? ` ${className}` : ''}`}
      aria-pressed={active}
      aria-label={active ? 'Показать все блюда' : 'Только любимые блюда'}
      data-testid="favorite-filter"
      onClick={onToggle}
    >
      <Heart size={16} aria-hidden fill={active ? 'currentColor' : 'none'} />
      {count != null && count > 0 && <span className="rf-filter-count">{count}</span>}
    </button>
  );
}
