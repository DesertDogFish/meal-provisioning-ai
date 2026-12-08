import { ChevronRight } from 'lucide-react';
import { humanizeCategory } from '../../utils/text';

export interface RecipeRowModel { id: string; name: string; category?: string | null; cookMinutes?: number | null; ingredients: number; }

/** k1233: строка мобильного каталога блюд (m-recipes .row). */
export default function RecipeListRow({ recipe, onOpen }: { recipe: RecipeRowModel; onOpen: () => void }) {
  const time = recipe.cookMinutes === 0 ? 'без готовки' : recipe.cookMinutes ? `${recipe.cookMinutes} мин` : '';
  return (
    <button type="button" className="recipe-row" data-testid="recipe-row" onClick={onOpen}>
      <span className="recipe-row-body">
        <span className="recipe-row-name">{recipe.name}</span>
        <span className="recipe-row-meta">
          {recipe.category ? humanizeCategory(recipe.category).toLowerCase() : 'без категории'}
          {time ? ` · ${time}` : ''} · {recipe.ingredients} продуктов
        </span>
      </span>
      <ChevronRight size={18} aria-hidden className="recipe-row-chev" />
    </button>
  );
}
