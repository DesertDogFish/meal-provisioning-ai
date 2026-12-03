/**
 * Navigation-п.5 (2026-10-31): read-only просмотр блюда из меню похода —
 * «полный рецепт в 1 тап» с названия карточки приёма. Данные — снепшот похода
 * (состав уже масштабирован под людей приёма), поэтому состав может отличаться
 * от справочника; ссылка «В справочнике» ведёт в `/recipes?view=<globalId>`
 * и рендерится только когда блюдо резолвится в ЖИВОЙ рецепт каталога
 * (удалённый из каталога рецепт — честная нота без битой ссылки).
 */
import { X, BookOpen } from 'lucide-react';
import { useState } from 'react';

import { formatAmount } from '../utils/calculations';
import { mealTypeLabels, servingsWord } from '../utils/text';
import type { Recipe } from '../types/tripDetail';

import { Button } from './Button';
import Modal from './Modal';

export interface RecipeViewSheetProps {
  /** блюдо из снепшота похода (или каталога) */
  recipe: Recipe;
  /** людей в приёме (масштаб состава); null — базовая порционность рецепта */
  servings?: number | null;
  /** строки состава, уже масштабированные под приём (из menuByDays) */
  ingredients: { name: string; amount: number; unit: string }[];
  /** id живого рецепта в глобальном каталоге; null — блюда там больше нет */
  catalogRecipeId: string | null;
  onClose: () => void;
  /** переход в каталог (`/recipes?view=<id>`); только при catalogRecipeId != null */
  onOpenInCatalog?: () => void;
  /**
   * Задача recipe-instructions-ui (п.7): переход в режим «Готовим»
   * (`/recipes/:id/cook`) — крупный текст, автонумерация, Wake Lock.
   * Не передали — кнопки нет (страницу/лист можно использовать без роутера).
   */
  onOpenCook?: () => void;
}

/** Сколько символов показываем до сворачивания. */
const COLLAPSED_CHARS = 320;

/**
 * Текст рецепта «как есть», с сохранением переводов строк.
 * `whitespace-pre-wrap` — принципиально: рецепт может прийти многострочным
 * блоком, и схлопывание переводов строк превратило бы его в кашу.
 */
function InstructionsText({ text }: { text: string }) {
  return (
    <div
      className="text-sm"
      style={{ color: 'var(--text)', whiteSpace: 'pre-wrap', lineHeight: 1.6 }}
      data-testid="recipe-sheet-instructions-text"
    >
      {text}
    </div>
  );
}

export function RecipeViewSheet({
  recipe, servings, ingredients, catalogRecipeId, onClose, onOpenInCatalog, onOpenCook,
}: RecipeViewSheetProps) {
  const people = servings ?? recipe.baseServings;
  // V41: текст рецепта одним блоком. Длинный — сворачиваем, чтобы лист не
  // превращался в бесконечную простыню посреди похода.
  const instructions = (recipe.instructions ?? '').trim();
  const [expanded, setExpanded] = useState(false);
  const isLong = instructions.length > COLLAPSED_CHARS;
  const shown = expanded || !isLong ? instructions : instructions.slice(0, COLLAPSED_CHARS).trimEnd() + '…';
  return (
    <Modal onClose={onClose}>
      <div
        className="modal-sheet rounded-2xl shadow-xl w-full max-w-lg p-6"
        style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        role="dialog"
        aria-modal="true"
        aria-label={`Блюдо: ${recipe.name}`}
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold" style={{ color: 'var(--text)' }}>{recipe.name}</h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-sm" style={{ color: 'var(--muted)' }}>
              <span
                className="px-2 py-0.5 text-xs font-medium rounded-full whitespace-nowrap"
                style={{ background: 'color-mix(in srgb, var(--wave-400) 14%, transparent)', color: 'var(--wave-300)' }}
              >
                {mealTypeLabels[recipe.mealType]}
              </span>
              <span className="whitespace-nowrap">{people} {servingsWord(people)}</span>
              {recipe.caloriesPerServing ? (
                <span className="whitespace-nowrap">{Math.round(recipe.caloriesPerServing)} ккал/{servingsWord(1)}</span>
              ) : null}
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Закрыть" title="Закрыть">
            <X size={18} />
          </Button>
        </div>

        <p className="cap mb-3" style={{ color: 'var(--text-2)' }} data-testid="recipe-sheet-snapshot-note">
          Данные снепшота похода: состав пересчитан на людей приёма и может отличаться от справочника.
        </p>

        <div className="space-y-2">
          {ingredients.map((ing, i) => (
            <div key={i} className="flex items-center justify-between py-2 px-3 rounded-lg" style={{ background: 'var(--elev)' }}>
              <span style={{ color: 'var(--text)' }}>{ing.name}</span>
              <span className="keep-num text-sm" style={{ color: 'var(--muted)' }}>{formatAmount(ing.amount, ing.unit)}</span>
            </div>
          ))}
        </div>

        {/* V41 (recipe-instructions-ui, п.7): рецепт «чуток отдельно».
            Если текста нет — честная заглушка, а НЕ пустой блок. */}
        <div className="mt-4 pt-4" style={{ borderTop: '1px solid var(--border)' }} data-testid="recipe-sheet-recipe-block">
          <h3 className="text-sm font-semibold mb-2" style={{ color: 'var(--text)' }}>Рецепт</h3>
          {recipe.description ? (
            <p className="cap mb-2" style={{ color: 'var(--text-2)' }} data-testid="recipe-sheet-description">
              {recipe.description}
            </p>
          ) : null}
          {instructions ? (
            <>
              <InstructionsText text={shown} />
              {isLong && !expanded ? (
                <Button variant="ghost" size="sm" className="mt-2" onClick={() => setExpanded(true)}
                        data-testid="recipe-sheet-expand">
                  Показать полностью
                </Button>
              ) : null}
            </>
          ) : (
            <p className="cap" style={{ color: 'var(--text-2)' }} data-testid="recipe-sheet-no-instructions">
              Рецепт не заполнен.
            </p>
          )}
          {onOpenCook && instructions ? (
            <div className="pt-3">
              <Button variant="soft" className="min-h-[44px]" onClick={onOpenCook} data-testid="recipe-sheet-cook-link">
                <BookOpen size={16} /> Открыть рецепт полностью
              </Button>
            </div>
          ) : null}
        </div>

        <div className="pt-4">
          {catalogRecipeId != null && onOpenInCatalog ? (
            <Button variant="soft" className="min-h-[44px]" onClick={onOpenInCatalog} data-testid="recipe-sheet-catalog-link">
              <BookOpen size={16} /> В справочнике
            </Button>
          ) : (
            <p className="cap" style={{ color: 'var(--text-2)' }} data-testid="recipe-sheet-no-catalog">
              Это блюдо — снепшот похода: в справочнике его больше нет, ссылка недоступна.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}

export default RecipeViewSheet;
