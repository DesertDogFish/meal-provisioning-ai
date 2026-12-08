/**
 * Подзадача 26 аудита (2026-10-29): карточка приёма пищи в меню по дням —
 * вынесена из `TripDetailPage.tsx` (R8/R9). Компонент презентационный:
 * состав/удаление — колбэками наверх (модалки и подтверждения живут в странице).
 */
import { ListChecks, Trash2 } from 'lucide-react';

import { formatAmount } from '../utils/calculations';
import { servingsWord } from '../utils/text';
import type { MealType, MenuDay } from '../types';
import type { TripMeal } from '../types/tripDetail';
import { mealTypeLabels } from '../utils/text'; // cleanup-п.9
import { useIsMobile } from './FilterSheet';

// cleanup-п.9: лейблы — из utils/text (единый источник)

// Бейджи приёмов пищи в палитре «Провиант» (wave/teal + amber)
// Fix-4 (п.7): четыре РАЗЛИЧИМЫХ цвета приёмов (раньше обед/ужин/перекус сливались
// в один «зелёный»): завтрак — янтарь, обед — волна/тил, ужин — сумеречный синий,
// перекус — коралл. Классы .badge-meal-* в index.css (токены дизайн-пака).
export const mealTypeColors: Record<MealType, string> = {
  BREAKFAST: 'badge-meal-breakfast',
  LUNCH: 'badge-meal-lunch',
  DINNER: 'badge-meal-dinner',
  SNACK: 'badge-meal-snack',
};

export interface TripMealCardProps {
  /** расчётная строка меню (calculateMenuByDays) */
  meal: MenuDay['meals'][number];
  /** серверная сущность приёма (snowshot дня); null — приём ещё не синхронизирован */
  tripMeal?: TripMeal | null;
  /** FORM-meal-composition-spec §2.2: открыть модалку «Состав приёма» */
  onOpenComposition: (mealId: string) => void;
  /** удалить приём (подтверждение — на стороне страницы) */
  onDelete: (mealId: string, mealName: string) => void;
  /** navigation-п.5: название блюда — ссылка на read-only просмотр рецепта */
  onViewRecipe?: (recipeId: string) => void;
}

export function TripMealCard({ meal, tripMeal, onOpenComposition, onDelete, onViewRecipe }: TripMealCardProps) {
  const isMobile = useIsMobile();
  const edited = Boolean((meal as { edited?: boolean }).edited);

  /* trip-web.html: строка приёма — тип 12 uppercase слева, блюдо, «×» справа. */
  if (!isMobile) {
    return (
      <div className="meal meal-row meal-row--web">
        <span className="meal-type">{mealTypeLabels[meal.mealType]}</span>
        <div className="meal-body">
          {(!onViewRecipe && !tripMeal) ? (
            <span className="meal-name">{meal.recipeName}</span>
          ) : (
          <button
            type="button"
            className="meal-name"
            data-testid="meal-recipe-link"
            aria-label={`Рецепт: ${meal.recipeName}`}
            title={tripMeal ? 'Открыть рецепт' : undefined}
            onClick={() => (onViewRecipe && meal.recipeId ? onViewRecipe(String(meal.recipeId)) : tripMeal && onOpenComposition(tripMeal.id))}
          >{meal.recipeName}</button>
          )}
          <span className="meal-servings">× {meal.servings} {servingsWord(meal.servings)}</span>
          {edited && <span className="badge meal-edited">изменено</span>}
          {tripMeal && (
            <button type="button" className="meal-compose" aria-label={`Состав приёма: ${meal.recipeName}`}
                    title="Состав приёма" onClick={() => onOpenComposition(tripMeal.id)}>
              <ListChecks size={15} aria-hidden />
            </button>
          )}
        </div>
        <button
          type="button"
          className="meal-del"
          aria-label={`Удалить приём пищи: ${meal.recipeName ?? ''}`}
          onClick={() => tripMeal && onDelete(tripMeal.id, meal.recipeName ?? 'приём')}
        >×</button>
      </div>
    );
  }

  return (
    <div className="meal meal-row">
      <span className={`meal-type ${mealTypeColors[meal.mealType]}`}>
        {mealTypeLabels[meal.mealType]}
      </span>
      <div className="meal-body flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {/* navigation-п.5: название блюда открывает рецепт (все роли, 1 тап) */}
          {onViewRecipe && meal.recipeId ? (
            <button
              type="button"
              className="meal-name-link font-medium"
              data-testid="meal-recipe-link"
              onClick={() => onViewRecipe(String(meal.recipeId))}
              title="Открыть рецепт блюда"
              style={{ color: 'var(--text)' }}
            >
              {meal.recipeName}
            </button>
          ) : (
            <span className="font-medium" style={{ color: 'var(--text)' }}>{meal.recipeName}</span>
          )}
          <span className="text-xs" style={{ color: 'var(--muted)' }}>({meal.servings} {servingsWord(meal.servings)})</span>
        </div>
      </div>
        <div className="meal-actions flex items-center gap-1">
          {/* FORM-meal-composition-spec §2.2: кнопка-иконка «Состав» на карточке приёма → Модалка B.
              bugs-app-ui п.5: иконки действий — .icon-action (рыжие), без инлайновых JS-ховеров */}
          <button
            onClick={() => tripMeal && onOpenComposition(tripMeal.id)}
            disabled={!tripMeal}
            className="icon-action p-1 rounded touch-hit"
            title="Состав приёма"
            aria-label={`Состав приёма: ${meal.recipeName ?? ''}`}
          >
            <ListChecks size={14} />
          </button>
          <button
            onClick={() => tripMeal && onDelete(tripMeal.id, meal.recipeName ?? 'приём')}
            className="icon-action p-1 rounded touch-hit"
            title={`Удалить приём: ${meal.recipeName ?? ''}`}
            aria-label={`Удалить приём пищи: ${meal.recipeName ?? ''}`}
          >
            <Trash2 size={14} />
          </button>
        </div>
      {/* bugs-trip-menu-stage п.5: на узком экране чипы состава — «простыня»;
          скрыты до md (состав и так виден тапом на блюдо — RecipeViewSheet) */}
      <div className="hidden md:flex flex-wrap gap-2 mt-2">
        {/* U30: добавленные в походе позиции видны рядом со «старыми»
            ингредиентами (бейдж «+»), замены подписываются источником */}
        {meal.ingredients.map((ing, i) => (
          <span
            key={i}
            className="text-xs px-2 py-0.5 rounded"
            title={ing.added ? 'Добавлено в походе' : ing.substitutedFrom ? `Замена: ${ing.substitutedFrom} → ${ing.name}` : undefined}
            style={ing.added ? {
              background: 'color-mix(in srgb, var(--wave-400) 14%, transparent)',
              color: 'var(--w1)',
              border: '1px solid color-mix(in srgb, var(--wave-400) 40%, transparent)',
              fontWeight: 600,
            } : { background: 'var(--elev)', color: 'var(--muted)' }}
          >
            {ing.added ? '+ ' : ''}{ing.name}: {formatAmount(ing.amount, ing.unit)}
            {ing.substitutedFrom ? ` ← ${ing.substitutedFrom}` : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

export default TripMealCard;
