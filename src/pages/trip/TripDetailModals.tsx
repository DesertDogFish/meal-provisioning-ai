import { useNavigate } from 'react-router-dom';

import AddMealModal from '../../components/AddMealModal';
import MealCompositionModal from '../../components/MealCompositionModal';
import ManualItemsModal from '../../components/ManualItemsModal';
import { RecipeViewSheet } from '../../components/RecipeViewSheet';
import { ConflictDialog } from '../../components/ConflictDialog';
import { globalCatalogRecipeId } from '../../utils/recipeRef';
import { manualForDay, manualForTrip } from '../../utils/manualItems';
import type { useTripDetail } from '../useTripDetail';

type D = ReturnType<typeof useTripDetail>;

export interface TripDetailModalsProps {
  d: D;
  trip: NonNullable<D['trip']>;
  view: NonNullable<D['view']>;
}

/** k1303: модалки и подтверждения страницы похода. */
export default function TripDetailModals({ d, trip, view }: TripDetailModalsProps) {
  const navigate = useNavigate();
  return (
    <>
      {/* Модалка A — «Добавить приём пищи» (FORM-spec §2.1): одна commit-кнопка,
          контекст дня, превью блюда; состав здесь НЕ редактируется.
          Fix-7 (п.7): люди приёма = люди дня (override дня ?? defaultPeople) */}
      {d.addMealCtx && (
        <AddMealModal
          tripId={trip.id}
          defaultPeople={trip.defaultPeople}
          dayPeople={
            trip.days?.find(dd => dd.id === d.addMealCtx?.dayId)?.peopleOverride ?? trip.defaultPeople
          }
          day={{ dayId: d.addMealCtx.dayId, dayDate: d.addMealCtx.dayDate, dayIndex: d.addMealCtx.dayIndex }}
          initialMealType={d.addMealCtx.mealType ?? 'LUNCH'}
          initialRecipeId={d.addMealCtx.recipeId}
          onClose={() => d.setAddMealCtx(null)}
          onAdded={d.handleMealAdded}
        />
      )}

      {/* Модалка B — «Состав приёма» (FORM-spec §2.2): только для существующего приёма,
          batch PUT composition + refetch summary после сохранения */}
      {d.compositionMeal && (
        <MealCompositionModal
          tripId={trip.id}
          mealId={d.compositionMeal.mealId}
          isAdmin={d.isEditorAdmin === true}
          onClose={() => d.setCompositionMeal(null)}
          onSaved={() => { d.reloadAfterMenuEdit(); }}
          onEditCatalogRecipe={(recipeId) => {
            // Fix-2 (п.7) + navigation-п.5: резолв снепшота в глобальный каталог —
            // общая утилита recipeRef (иначе /recipes?edit= не находит блюдо).
            navigate(`/recipes?edit=${globalCatalogRecipeId(recipeId, d.tripRecipes)}`);
          }}
        />
      )}

      {/* navigation-п.5: sheet read-only просмотра блюда из меню — данные снепшота
          (состав на людей приёма + ккал) и выход в каталог /recipes?view=<globalId>;
          удалённое из каталога блюдо — нота вместо битой ссылки */}
      {d.viewRecipeId && (() => {
        const recipe = d.recipesMap.get(String(d.viewRecipeId));
        if (!recipe) return null;
        const mealRow = view.menuByDays
          .flatMap(day => day.meals)
          .find(m => String(m.recipeId) === String(d.viewRecipeId));
        const globalId = globalCatalogRecipeId(d.viewRecipeId, d.tripRecipes);
        const inCatalog = d.recipes.some(r => String(r.id) === globalId);
        const ingredients = mealRow
          ? mealRow.ingredients.map(i => ({ name: i.name, amount: i.amount, unit: i.unit }))
          : (recipe.ingredients ?? []).map((ri) => ({
              name: ri.ingredient?.name ?? 'Неизвестный',
              amount: Number(ri.amount),
              unit: ri.ingredient?.unit ?? 'PCS',
            }));
        return (
          <RecipeViewSheet
            recipe={recipe}
            servings={mealRow?.servings ?? null}
            ingredients={ingredients}
            catalogRecipeId={inCatalog ? globalId : null}
            onClose={() => d.setViewRecipeId(null)}
            onOpenInCatalog={inCatalog ? () => navigate(`/recipes?view=${globalId}`) : undefined}
            // V41 (recipe-instructions-ui, п.8): «открыть рецепт полностью» —
            // экран «Готовим» с крупным текстом и Wake Lock. Порции передаём,
            // чтобы состав на кухне совпадал с тем, на сколько людей готовят.
            onOpenCook={recipe.instructions ? () => navigate(
              `/recipes/${encodeURIComponent(String(recipe.id))}/cook` +
              (mealRow?.servings ? `?servings=${mealRow.servings}` : '')
            ) : undefined}
          />
        );
      })()}

      {/* Fix-6 (п.7): брендовый диалог подтверждений */}
      {d.confirmDialog}

      {/* BL-41 (AU-13): конфликт оптимистичной блокировки — диалог «данные изменились»
          с повторной загрузкой. Слушает сигнал из api/client, поэтому срабатывает
          на любой мутации похода, не только на этой вкладке. */}
      <ConflictDialog onReload={d.reloadAfterConflict} />

      {/* Модалка ручных позиций (U40): продукты к дню (dayId) или ко всему походу (null) */}
      {d.manualCtx && (
        <ManualItemsModal
          tripId={trip.id}
          dayId={d.manualCtx.dayId}
          dayLabel={d.manualCtx.dayLabel}
          isAdmin={d.isEditorAdmin === true}
          items={d.manualCtx.dayId == null
            ? manualForTrip(d.manualItems)
            : manualForDay(d.manualItems, d.manualCtx.dayId)}
          products={view.manualProductOptions}
          onClose={() => d.setManualCtx(null)}
          onChanged={() => { void d.refreshManual(); }}
        />
      )}
    </>
  );
}
