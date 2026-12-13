import { useIsMobile } from './FilterSheet';
import { RecipeEditorMobile } from './recipeEditor/RecipeEditorMobile';
import { RecipeEditorWeb } from './recipeEditor/RecipeEditorWeb';
import { useRecipeForm, type RecipeEditorFormOptions } from './recipeEditor/useRecipeForm';

export type { EditorProduct, EditableRecipe } from './recipeEditorHelpers';

/**
 * k2479: контейнер редактора блюда. Логика формы — в useRecipeForm, разметка
 * разведена по шеллам: веб (модалка 1040, две колонки) и мобильный
 * (полноэкранный вид). Стили тоже раздельные:
 *   src/styles/recipe-editor-web.css    — скоуп #recipe-editor;
 *   src/styles/recipe-editor-mobile.css — скоуп [data-recipe-editor].
 * Ветку выбирает шелл (useIsMobile), а не media query в CSS.
 */
export default function RecipeEditorModal(props: RecipeEditorFormOptions) {
  const form = useRecipeForm(props);
  const isMobile = useIsMobile();
  return isMobile ? <RecipeEditorMobile form={form} /> : <RecipeEditorWeb form={form} />;
}
