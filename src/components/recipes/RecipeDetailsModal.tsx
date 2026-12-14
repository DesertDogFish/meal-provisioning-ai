import { Heart, Pencil, Trash2, X } from 'lucide-react';

import type { Recipe } from '../../types';
import { formatAmount } from '../../utils/calculations';
import { humanizeCategory, mealTypeLabels, servingsWord } from '../../utils/text';
import { Button } from '../Button';
import Modal from '../Modal';
import RecipeThumbnail from '../RecipeThumbnail';

export interface RecipeDetailsModalProps {
  recipe: Recipe;
  isAdmin: boolean;
  onClose: () => void;
  onEdit: (recipe: Recipe) => void;
  onDelete: (recipe: Recipe) => void;
  /** k2926: пометить/снять «любимое», не выходя из карточки. */
  onToggleFavorite?: (recipe: Recipe) => void;
}

/** k1185: модалка деталей рецепта (перенесена из RecipesPageView). */
export default function RecipeDetailsModal({ recipe, isAdmin, onClose, onEdit, onDelete, onToggleFavorite }: RecipeDetailsModalProps) {
  // k2479 (просмотр по макету): шаги хранятся текстом, в просмотре нумеруем сами.
  const steps = (recipe.instructions ?? '').split('\n').map(s => s.trim()).filter(Boolean);
  return (
    <Modal onClose={onClose}>
      <div className="modal-sheet rounded-2xl shadow-xl w-full max-w-lg p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }} role="dialog" aria-modal="true" aria-label={`Блюдо: ${recipe.name}`}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-xl font-bold" style={{ color: 'var(--text)' }}>{recipe.name}</h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-sm" style={{ color: 'var(--muted)' }}>
              <span className="px-2 py-0.5 text-xs font-medium rounded-full whitespace-nowrap" style={{ background: 'color-mix(in srgb, var(--wave-400) 14%, transparent)', color: 'var(--wave-300)' }}>
                {mealTypeLabels[recipe.mealType]}
              </span>
              {recipe.category && <span className="recipe-category-badge whitespace-nowrap">{humanizeCategory(recipe.category)}</span>}
              <span className="whitespace-nowrap">{recipe.baseServings} {servingsWord(recipe.baseServings)}</span>
              {recipe.caloriesPerServing && <span className="whitespace-nowrap">{Math.round(recipe.caloriesPerServing)} ккал/{servingsWord(1)} · рассчитано из продуктов</span>}
              <span className="px-2 py-0.5 text-xs rounded-full whitespace-nowrap" style={{ background: 'var(--elev)', color: 'var(--muted)' }}>
                {recipe.source === 'MANUAL' ? 'Вручную' : recipe.source === 'API' ? 'API' : 'AI'}
              </span>
              {recipe.sourceUrl && (
                <a href={recipe.sourceUrl} target="_blank" rel="noreferrer" className="underline whitespace-nowrap" style={{ color: 'var(--w1)' }} data-testid="recipe-source-link">
                  {recipe.sourceName || 'Источник'}
                </a>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onToggleFavorite && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onToggleFavorite(recipe)}
                aria-label={recipe.favorite ? 'Убрать из любимых' : 'В любимые'}
                aria-pressed={recipe.favorite === true}
                title={recipe.favorite ? 'Убрать из любимых' : 'В любимые'}
                data-testid="recipe-details-fav"
                icon={<Heart size={16} fill={recipe.favorite ? 'currentColor' : 'none'} />}
                style={recipe.favorite ? { color: 'var(--danger)' } : undefined}
              />
            )}
            {isAdmin && (
              <>
                <Button variant="ghost" size="sm" onClick={() => onEdit(recipe)} aria-label="Редактировать рецепт" title="Редактировать">
                  <Pencil size={16} />
                </Button>
                <Button variant="danger" size="sm" onClick={() => onDelete(recipe)} aria-label="Удалить рецепт" title="Удалить">
                  <Trash2 size={16} />
                </Button>
              </>
            )}
            <Button variant="ghost" size="sm" onClick={onClose} aria-label="Закрыть" title="Закрыть">
              <X size={18} />
            </Button>
          </div>
        </div>
        {/* k1693: картинка из БД (видят все) — приоритетнее ссылки, которая есть только у админа. */}
        <div className="mb-3"><RecipeThumbnail imageUrl={recipe.imageUrl} imageAssetId={recipe.imageAssetId} name={recipe.name} size={160} /></div>
        <h3 className="font-semibold mb-2" style={{ color: 'var(--text)' }}>Ингредиенты:</h3>
        <div className="space-y-2">
          {recipe.ingredients.map(ri => (
            <div key={ri.ingredientId} className="flex items-center justify-between py-2 px-3 rounded-lg" style={{ background: 'var(--elev)' }}>
              <span style={{ color: 'var(--text)' }}>{ri.ingredient?.name || 'Неизвестный'}</span>
              <span className="text-sm" style={{ color: 'var(--muted)' }}>{formatAmount(ri.amount, ri.ingredient?.unit || 'PCS')}</span>
            </div>
          ))}
        </div>
        {recipe.description ? (
          <p className="mt-4" style={{ color: 'var(--text-2)' }} data-testid="recipe-details-description">{recipe.description}</p>
        ) : null}
        {steps.length > 0 ? (
          <div className="mt-4" data-testid="recipe-details-steps">
            <h3 className="font-semibold mb-2" style={{ color: 'var(--text)' }}>Рецепт</h3>
            <ol className="space-y-1 pl-5" style={{ color: 'var(--text)', listStyle: 'decimal' }}>
              {steps.map((step, i) => <li key={i}>{step}</li>)}
            </ol>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
