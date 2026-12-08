/* eslint-disable @typescript-eslint/no-unused-vars */
// @ts-nocheck
import { useState } from 'react';
import { Link2, PackagePlus, Pencil, Plus, Search, Trash2, Utensils, X } from 'lucide-react';
import { Flame } from 'lucide-react';

import { MealType } from '../types';
import { formatAmount } from '../utils/calculations';
import { humanizeCategory, servingsWord, ingredientsWord, mealTypeLabels, dishesWord, categoriesWord } from '../utils/text';
import CustomSelect from '../components/CustomSelect'; // Fix-5 (п.19): «Все категории» — как везде
import { api } from '../api/client';
import Modal from '../components/Modal';
import PageHero from '../components/PageHero'; // BUG-002: hero-шапка страницы
import { useIsMobile } from '../components/FilterSheet';
import RecipeEditorModal from '../components/RecipeEditorModal';
import { RecipeThumbnail } from '../components/RecipeThumbnail';
import FilterSheet from '../components/FilterSheet';
import BottomSheet from '../components/BottomSheet';
import { Button } from '../components/Button';
import PageLoader from '../components/PageLoader';

import { useRecipesPage } from './useRecipesPage';

export type RecipesPageVm = ReturnType<typeof useRecipesPage>;
import RecipesWebView from './RecipesWebView';

import RecipeToMenuSheet from '../components/recipes/RecipeToMenuSheet';
import RecipeDetailsModal from '../components/recipes/RecipeDetailsModal';

/**
 * Задача «убрать any»: тип vm ВЫВОДИТСЯ из хука (ReturnType<typeof useRecipesPage>).
 * Ручной интерфейс разъехался бы с реализацией при первой правке хука — и вью
 * молча читала бы несуществующее поле вместо ошибки компиляции.
 */
export default function RecipesMobileView({ vm }: { vm: RecipesPageVm }) {
  const {
    categories,
    counts,
    dropParam,
    editingRecipe,
    editorOpen,
    error,
    filterCategory,
    filterIngredient,
    filterIngredientName,
    filterMealType,
    filtered,
    handleDelete,
    loadRecipes,
    loading,
    menuSheet,
    menuTrip,
    menuTrips,
    navigate,
    noFireOnly,
    openCreate,
    openEdit,
    recipes,
    resetFilters,
    search,
    selected,
    setEditorOpen,
    setFilterCategory,
    setFilterIngredient,
    setFilterMealType,
    setMenuSheet,
    setMenuTrip,
    setMenuTrips,
    setNoFireOnly,
    setSearch,
    setSelectedRecipe,
    setVisibleCount,
    visibleCount,
    confirmDialog,
    isAdmin,
  } = vm;
  const isMobile = useIsMobile();
  if (loading) {
    return (
      <div className="space-y-6">
        {isMobile ? <PageHero title="Блюда" /> : (
          <div className="page-head"><div><h1>Блюда</h1><div className="head-sub">Загрузка каталога…</div></div></div>
        )}
        {/* Fix-10 (п.4): брендовый лоаджер вместо «Загрузка…» */}
        <PageLoader />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        {isMobile ? (
          <PageHero
            title="Блюда"
            subtitle={<span style={{ color: 'var(--fire)' }}>{error}</span>}
            right={<Button variant="ghost" onClick={loadRecipes}>Повторить</Button>}
          />
        ) : (
          <div className="page-head">
            <div><h1>Блюда</h1><div className="head-sub" style={{ color: 'var(--fire)' }}>{error}</div></div>
            <div className="head-actions flex"><Button variant="ghost" onClick={loadRecipes}>Повторить</Button></div>
          </div>
        )}
      </div>
    );
  }


  return (
    <div className="space-y-6">
      {/* Fix-7 (п.5) + BUG-001/BUG-002 (tasks/bugs-page-headers.md): шапка — PageHero:
          h1 «Блюда», НИЖЕ строкой счётчики (паттерн «Продукты»), кнопка создания
          справа; блок отделён фоновым арт-слоем */}
      {isMobile ? (
        <div className="m-trips-head" data-testid="m-recipes-head">
          <div className="m-topbar">
            <h1>Блюда</h1>
            {isAdmin ? (
              <div className="flex gap-1">
                <button type="button" className="icon-btn primary" aria-label="Создать блюдо" onClick={openCreate}><Plus size={18} aria-hidden /></button>
              </div>
            ) : null}
          </div>
          <div className="m-subtitle">{recipes.length} {dishesWord(recipes.length)} · {categories.length} {categoriesWord(categories.length)}</div>
        </div>
      ) : (
        <div className="page-head" data-testid="recipes-page-head">
          <div>
            <h1>Блюда</h1>
            <div className="head-sub">{recipes.length} {dishesWord(recipes.length)} · {categories.length} {categoriesWord(categories.length)}</div>
          </div>
          {isAdmin && (
            <div className="head-actions flex">
              <Button variant="primary" iconOnly onClick={openCreate}
                      aria-label="Создать блюдо" title="Создать блюдо"
                      icon={<Plus size={18} />} />
            </div>
          )}
        </div>
      )}

      <RecipesMobileCatalog vm={vm} />
      {menuSheet && (
        <BottomSheet
          title={menuTrip ? `День похода «${menuTrip.name}»` : 'В меню какого похода?'}
          onClose={() => setMenuSheet(null)}
          testId="recipe-to-menu-sheet"
        >
          {!menuTrip && (
            <div role="list">
              {menuTrips == null && <p className="cap" style={{ color: 'var(--muted)' }}>Загрузка походов…</p>}
              {menuTrips != null && menuTrips.length === 0 && (
                <p className="cap" style={{ color: 'var(--muted)' }}>Походов нет — создайте поход, чтобы добавлять блюда в меню.</p>
              )}
              {(menuTrips ?? []).map(t => (
                <button key={t.id} type="button" role="listitem" className="sheet-option" data-testid={`menu-sheet-trip-${t.id}`}
                        onClick={() => setMenuTrip(t)}>
                  {t.name}
                </button>
              ))}
            </div>
          )}
          {menuTrip && (
            <div role="list">
              {(menuTrip.days ?? []).map((d, i: number) => (
                <button key={d.id} type="button" role="listitem" className="sheet-option" data-testid={`menu-sheet-day-${d.id}`}
                        onClick={() => {
                          const dayId = String(d.id);
                          setMenuSheet(null);
                          // navigation-п.1: блюдо переносится в модалку приёма (?recipe=)
                          navigate(`/trips/${menuTrip.id}?stage=menu&addMeal=${dayId}${menuSheet ? `&recipe=${menuSheet.id}` : ''}`);
                        }}>
                  {new Date(d.dayDate).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' })}
                  <span className="cap" style={{ color: 'var(--text-2)' }}>день {i + 1}</span>
                </button>
              ))}
              {(menuTrip.days ?? []).length === 0 && (
                <p className="cap" style={{ color: 'var(--muted)' }}>В походе ещё нет дней — даты вне границ похода.</p>
              )}
            </div>
          )}
        </BottomSheet>
      )}

      {/* Модалка деталей рецепта. U13/U21 (список багов 25.10): единая шапка —
          название, бейджи и действия (править/удалить/крестик) в одном месте;
          «огромная кнопка Закрыть» внизу убрана, крестик — как во всех модалках.
          U4: «1 порция» не переносится на две строки (whitespace-nowrap). */}
      {selected && (
        <Modal onClose={() => setSelectedRecipe(null)}>
          <div className="modal-sheet rounded-2xl shadow-xl w-full max-w-lg p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }} role="dialog" aria-modal="true" aria-label={`Блюдо: ${selected.name}`}>
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="min-w-0">
                <h2 className="text-xl font-bold" style={{ color: 'var(--text)' }}>{selected.name}</h2>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-sm" style={{ color: 'var(--muted)' }}>
                  <span className="px-2 py-0.5 text-xs font-medium rounded-full whitespace-nowrap" style={{ background: 'color-mix(in srgb, var(--wave-400) 14%, transparent)', color: 'var(--wave-300)' }}>
                    {mealTypeLabels[selected.mealType]}
                  </span>
                  {selected.category && <span className="recipe-category-badge whitespace-nowrap">{humanizeCategory(selected.category)}</span>}
                  <span className="whitespace-nowrap">{selected.baseServings} {servingsWord(selected.baseServings)}</span>
                  {selected.caloriesPerServing && <span className="whitespace-nowrap">{Math.round(selected.caloriesPerServing)} ккал/{servingsWord(1)} · рассчитано из продуктов</span>}
                  <span className="px-2 py-0.5 text-xs rounded-full whitespace-nowrap" style={{ background: 'var(--elev)', color: 'var(--muted)' }}>
                    {selected.source === 'MANUAL' ? 'Вручную' : selected.source === 'API' ? 'API' : 'AI'}
                  </span>
                  {selected.sourceUrl && (
                    <a href={selected.sourceUrl} target="_blank" rel="noreferrer" className="underline whitespace-nowrap" style={{ color: 'var(--w1)' }} data-testid="recipe-source-link">
                      {selected.sourceName || 'Источник'}
                    </a>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {isAdmin && (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(selected)} aria-label="Редактировать рецепт" title="Редактировать">
                      <Pencil size={16} />
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => handleDelete(selected)} aria-label="Удалить рецепт" title="Удалить">
                      <Trash2 size={16} />
                    </Button>
                  </>
                )}
                <Button variant="ghost" size="sm" onClick={() => setSelectedRecipe(null)} aria-label="Закрыть" title="Закрыть">
                  <X size={18} />
                </Button>
              </div>
            </div>

            <div className="mb-3">
              <RecipeThumbnail imageUrl={selected.imageUrl} name={selected.name} size={160} />
            </div>
            <h3 className="font-semibold mb-2" style={{ color: 'var(--text)' }}>Ингредиенты:</h3>
            <div className="space-y-2">
              {selected.ingredients.map(ri => (
                <div key={ri.ingredientId} className="flex items-center justify-between py-2 px-3 rounded-lg" style={{ background: 'var(--elev)' }}>
                  <span style={{ color: 'var(--text)' }}>{ri.ingredient?.name || 'Неизвестный'}</span>
                  <span className="text-sm" style={{ color: 'var(--muted)' }}>{formatAmount(ri.amount, ri.ingredient?.unit || 'PCS')}</span>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {editorOpen && (
        <RecipeEditorModal
          recipe={editingRecipe}
          categories={categories}
          isAdmin={isAdmin}
          onClose={() => setEditorOpen(false)}
          onSaved={() => { loadRecipes(); }}
        />
      )}

      {/* Fix-6 (п.7): брендовый диалог подтверждений */}
      {confirmDialog}
    </div>
  );
}
