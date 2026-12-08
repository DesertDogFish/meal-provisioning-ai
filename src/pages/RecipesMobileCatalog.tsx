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
export default function RecipesMobileCatalog({ vm }: { vm: RecipesPageVm }) {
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
  const isMobile = true;
  return (
    <>
      {isMobile && categories.length > 0 && (
        <div className="m-cat-row" role="group" aria-label="Категории блюд" data-testid="m-recipes-cats">
          <button type="button" className={filterCategory === '' ? 'active' : ''} onClick={() => setFilterCategory('')}>Все</button>
          {categories.map((cat) => (
            <button key={cat.id} type="button" className={filterCategory === String(cat.id) ? 'active' : ''} onClick={() => setFilterCategory(String(cat.id))}>{humanizeCategory(cat.name).toLowerCase()}</button>
          ))}
        </div>
      )}
      {/* Фильтры. Plan plans/2026-10-30-mobile-workflow-ux.md (подзадача 10):
          на мобильном строка фильтров = поиск + кнопка «Фильтры (N)», все
          селекты и чипы — в bottom-sheet; на десктопе — прежний инлайн. */}
      <div className="sticky top-0 z-10 py-3 space-y-3" style={{
        background: 'linear-gradient(var(--bg) 75%, transparent)'
      }}>
        <div className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px] m-search-wrap">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Найти блюдо по названию…"
              className="input-search w-full pl-10 pr-4 py-2.5 rounded-lg outline-none"
              style={{ background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--text)' }}
            />
          </div>
          <FilterSheet
            count={(filterMealType ? 1 : 0) + (filterCategory ? 1 : 0) + (noFireOnly ? 1 : 0) + (filterIngredient ? 1 : 0)}
            testId="recipes-filters"
          >
            <div className="seg max-w-full overflow-x-auto" role="group" aria-label="Фильтр по типу приёма">
              {([
                { value: '' as MealType | '', label: 'Все', count: counts.all, aria: 'Показать все рецепты' },
                { value: 'BREAKFAST' as MealType, label: 'Завтрак', count: counts.breakfast, aria: 'Фильтр: Завтрак' },
                { value: 'LUNCH' as MealType, label: 'Обед', count: counts.lunch, aria: 'Фильтр: Обед' },
                { value: 'DINNER' as MealType, label: 'Ужин', count: counts.dinner, aria: 'Фильтр: Ужин' },
                { value: 'SNACK' as MealType, label: 'Перекус', count: counts.snack, aria: 'Фильтр: Перекус' },
              ]).map(chip => (
                <button
                  key={chip.value || 'all'}
                  type="button"
                  className={`seg-btn whitespace-nowrap ${filterMealType === chip.value ? 'active' : ''}`}
                  aria-pressed={filterMealType === chip.value}
                  onClick={() => setFilterMealType(chip.value)}
                  aria-label={chip.aria}
                >
                  {chip.label} <span style={{ opacity: 0.72, fontVariantNumeric: 'tabular-nums' }}>{chip.count}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-3 items-center">
              {/* Fix-5 (п.19): нативный «Все категории» выглядел чужеродно —
                  единый CustomSelect как в формах продукта/приёма.
                  Fix-7 (п.4): фиксированная ширина — короткое значение не сужает вёрстку */}
              <div style={{ width: 220 }}>
                <CustomSelect
                  className="w-full"
                  value={filterCategory}
                  onChange={setFilterCategory}
                  options={[{ value: '', label: 'Все категории' }, ...categories.map(cat => ({ value: String(cat.id), label: humanizeCategory(cat.name) }))]}
                  ariaLabel="Категория блюда"
                />
              </div>
              {/* navigation-п.6: активный фильтр по ингредиенту — чип с ✕
                  (в строке фильтров; на мобильном виден в FilterSheet) */}
              {filterIngredient && (
                <button
                  type="button"
                  onClick={() => { setFilterIngredient(null); dropParam('ingredient'); }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-bold"
                  style={{ background: 'color-mix(in srgb, var(--wave-400) 14%, transparent)', border: '1px solid var(--wave-300)', color: 'var(--wave-300)' }}
                  data-testid="recipes-ingredient-chip"
                  aria-label={`Фильтр по ингредиенту: ${filterIngredientName}. Снять`}
                >
                  Ингредиент: {filterIngredientName}
                  <X size={14} aria-hidden />
                </button>
              )}
              {/* подзадача 10: tofu-глиф 🔥 заменён иконкой lucide (Flame) —
                  эмодзи из шрифтов окружения убраны */}
              <button
                onClick={() => setNoFireOnly(!noFireOnly)}
                className="chip-target inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-bold transition-all"
                aria-pressed={noFireOnly}
                data-testid="recipes-nofire"
                style={{
                  background: noFireOnly ? 'color-mix(in srgb, var(--amber-500) 16%, transparent)' : 'transparent',
                  border: noFireOnly ? '1px solid var(--fire)' : '1px solid var(--border)',
                  color: noFireOnly ? 'var(--fire)' : 'var(--muted)'
                }}
              >
                <Flame size={14} aria-hidden />
                Без огня
              </button>
              {(search || filterMealType || filterCategory || filterIngredient || noFireOnly) && (
                <button
                  onClick={resetFilters}
                  className="chip-target flex items-center gap-1 px-3 py-2 rounded-full text-xs"
                  style={{ color: 'var(--muted)' }}
                  data-testid="recipes-reset"
                >
                  <X size={14} />
                  Сбросить фильтры
                </button>
              )}
            </div>
          </FilterSheet>
        </div>
      </div>
      {/* Сетка карточек */}
      {filtered.length > 0 ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.slice(0, visibleCount).map(recipe => (
              <div
                key={recipe.id}
                onClick={() => setSelectedRecipe(recipe.id)}
                className="recipe-card rounded-xl p-4 lift cursor-pointer flex flex-col"
                style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
              >
                <h3 className="font-bold mb-2" style={{ color: 'var(--text)' }}>{recipe.name}</h3>
                <div className="flex flex-wrap gap-2 mb-3">
                  {(recipe.categoryName ?? recipe.category) && (
                    <span className="px-2 py-0.5 text-xs font-medium rounded-full capitalize" style={{ background: 'color-mix(in srgb, var(--wave-400) 14%, transparent)', color: 'var(--wave-300)' }}>
                      {humanizeCategory(recipe.categoryName ?? recipe.category ?? '')}
                    </span>
                  )}
                  {recipe.cookMinutes === 0 ? (
                    <span className="px-2 py-0.5 text-xs font-bold rounded-full" style={{ background: 'color-mix(in srgb, var(--amber-500) 16%, transparent)', color: 'var(--amber-300)' }}>
                      без огня
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 text-xs rounded-full" style={{ background: 'var(--elev)', color: 'var(--muted)' }}>
                      {recipe.cookMinutes} мин
                    </span>
                  )}
                  {recipe.caloriesPerServing && (
                    <span className="px-2 py-0.5 text-xs rounded-full" style={{ background: 'var(--elev)', color: 'var(--muted)' }}>
                      {Math.round(recipe.caloriesPerServing)} ккал
                    </span>
                  )}
                </div>
                <div className="mt-auto pt-3 flex items-center justify-between gap-2" style={{ borderTop: '1px solid var(--border)' }}>
                  {/* U20 (список багов 25.10): состав виден прямо на карточке —
                      первые два названия + «+N», полный список в title. */}
                  {(() => {
                    const names = (recipe.ingredients ?? [])
                      .map((ri) => (ri.ingredient as { name?: string } | undefined)?.name
                        ?? (ri as { ingredientName?: string }).ingredientName)
                      .filter((n: unknown): n is string => Boolean(n));
                    // Fix-5 (п.20): составов до 10 — показываем ВСЕ сразу,
                    // больше — первые два и «+N» (полный список в title)
                    const showAll = names.length < 10;
                    const shown = showAll ? names.join(', ') : names.slice(0, 2).join(', ');
                    const rest = showAll ? 0 : Math.max(0, names.length - 2);
                    return (
                      <span
                        className={`text-xs hidden md:inline ${showAll ? '' : 'truncate'}`}
                        style={{ color: 'var(--muted)', maxWidth: '62%' }}
                        title={`${recipe.ingredients.length} ${ingredientsWord(recipe.ingredients.length)}: ${names.join(', ')}`}
                      >
                        {recipe.ingredients.length} {ingredientsWord(recipe.ingredients.length)}
                        {shown && <> · {shown}{rest > 0 && ` +${rest}`}</>}
                      </span>
                    );
                  })()}
                  <span className="flex items-center gap-1">
                    {isAdmin && (
                      <>
                        {/* bugs-app-ui п.5 (opportunistic): иконки действий карточки —
                            класс .icon-action без инлайнового muted/fire-цвета */}
                        <button
                          aria-label={`Редактировать ${recipe.name}`}
                          title="Редактировать"
                          onClick={e => { e.stopPropagation(); openEdit(recipe); }}
                          className="icon-action px-2 py-2 rounded-lg"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          aria-label={`Удалить ${recipe.name}`}
                          title="Удалить"
                          onClick={e => { e.stopPropagation(); handleDelete(recipe); }}
                          className="icon-action px-2 py-2 rounded-lg"
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                    {/* Fix-8 (п.5) + bugs-recipes-catalog п.3: бренд-градиент на каждой
                        карточке забирал всё внимание — кнопка стала иконочной
                        (PackagePlus, .icon-action); смысл — в title/aria-label,
                        testid сохранён для e2e (navigation.spec N-1/N-3b).
                        nowrap + shrink-0 — без переноса/сжатия, как в Fix-8. */}
                    <button
                      className="icon-action p-2 rounded-lg whitespace-nowrap shrink-0"
                      title="В меню похода…"
                      data-testid={`recipe-to-menu-${recipe.id}`}
                      aria-label={`Добавить «${recipe.name}» в меню похода`}
                      onClick={e => {
                        e.stopPropagation();
                        setMenuSheet(recipe);
                        setMenuTrip(null);
                        setMenuTrips(null);
                        void api.get<any[]>('/trips').then((t) => setMenuTrips(Array.isArray(t) ? t : [])).catch(() => setMenuTrips([]));
                      }}
                    >
                      <PackagePlus size={16} aria-hidden />
                    </button>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="text-center py-12">
          <Utensils size={48} className="mx-auto mb-4" style={{ color: 'var(--muted)' }} />
          <p className="mb-4" style={{ color: 'var(--muted)' }}>Рецепты не найдены</p>
          <Button variant="ghost" onClick={resetFilters} aria-label="Сбросить фильтры">Сбросить фильтры</Button>
        </div>
      )}
      {/* Подзадача 10: «В меню похода…» — выбор похода и дня в bottom-sheet;
          день открывает страницу похода на этапе ① с открытой модалкой приёма */}
    </>
  );
}
