/**
 * Подзадача 26 аудита (2026-10-29): состояние и мутации страницы похода,
 * вынесенные из `TripDetailPage.tsx` (R8/R9) в хук. Страница осталась тонкой
 * обёрткой: layout + вкладки + модалки; производные данные считает чистый
 * модуль `utils/tripDerived.ts`, презентация — в компонентах Trip*.
 *
 * ЕДИНСТВЕННЫЙ владелец состояния (критерий «нет дублирования state»):
 * компоненты получают данные и колбэки только через props.
 */
import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams } from 'react-router-dom';

import { api } from '../api/client';
import { useToast } from '../components/ToastProvider';
import { useConfirm } from '../components/ConfirmDialog'; // Fix-6 (п.7)
import { ingredientKeyOf } from '../utils/checklist';
import { sortMeals } from '../utils/mealOrder';
import { loadActualPrices, loadExcluded, setExcluded as persistExcluded, loadBought, setBought as persistBought, loadActualQty, onTripStageChange, refreshBoughtFromServer, forgetTripBoughtSyncState, refreshActualQtyFromServer, forgetTripActualQtySyncState, type ChecklistActual, type ActualPriceDraft } from '../utils/tripStaging'; // U32 + Fix-2(п.6) + Fix-5(п.21) + Fix-8(п.6)
import { type TripIngredientEdit } from '../api/tripEdits'; // U30
import { deleteManualItem, type TripManualItem } from '../api/tripManualItems'; // U40
import type { SortDir } from '../utils/rowSort'; // U26–U28
import { getServerExclusions, parseExclusionKey } from '../api/shoppingExclusions'; // Fix-3 / R2
import { enqueueTripEdit, flushTripEdits } from '../offline/tripEditsOffline';
import { deleteLocalManualItem, isNetworkError } from '../offline/tripLocalActions';
import { deriveTripView } from '../utils/tripDerived';
import { hydrateChecklist } from '../repositories/ChecklistStore'; // k201: «взято»/факт из Dexie

// Стадия этапа: per-trip ключ, приоритет URL, одноразовая миграция старого ключа.
import { writeSavedStage } from '../utils/tripStage';
import { useAuth } from '../components/AuthProvider'; // cleanup-п.7: роль — из контекста
import type { AddMealDayContext } from '../components/AddMealModal';
import type { MealType } from '../types';
import type { Trip, Recipe, Price, TabType, ShoppingSortField } from '../types/tripDetail';
import type { Ingredient } from '../types';

import { useStageApprovals } from './useStageApprovals'; // k1687 (R8): авто-подтверждение стадий
import { useTripStage } from './useTripStage'; // k1687 (R8): стадия этапа
import { useCheckPriceActions } from './tripDetail/useCheckPriceActions'; // k1687 (R8): цены чеков
import { useChecklistMarks } from './tripDetail/useChecklistMarks'; // k1687 (R8): «взято»/факт
import { useTripLoadData } from './tripDetail/useTripLoadData'; // k1687 (R8): загрузка похода
import { useTripMutations } from './tripDetail/useTripMutations'; // k1687 (R8): мутации

export function useTripDetail() {
  const { showError, showInfo } = useToast();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { id } = useParams<{ id: string }>();
  const { activeTab, applyStage, searchParams, setSearchParams, stageResolved } = useTripStage(id);
  const addMealHandled = useRef(false);

  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set());
  const [editingDay, setEditingDay] = useState<string | null>(null);
  const [dayPeopleOverride, setDayPeopleOverride] = useState('');
  const [trip, setTrip] = useState<Trip | null>(null);
  const { invalidateApprovals, confirmTransition: confirmTransitionFor, approvalsStale } = useStageApprovals({
    trip,
    setTrip,
    showError,
  });

  const confirmTransition = (target: TabType) => confirmTransitionFor(target, activeTab);

  const setActiveTab = (t: TabType) => {
    applyStage(t);
    confirmTransition(t);
  };
  useEffect(() => {
    if (!id || !stageResolved) return;
    if (!trip || String(trip.id) !== String(id)) return;
    writeSavedStage(id, activeTab);
  }, [id, trip, activeTab, stageResolved]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [viewRecipeId, setViewRecipeId] = useState<string | null>(null);
  const [tripRecipes, setTripRecipes] = useState<Recipe[]>([]);
  const recipesMap = useMemo(
    () => new Map([...recipes, ...tripRecipes].map((r: Recipe) => [r.id, r])),
    [recipes, tripRecipes]
  );

  const [prices, setPrices] = useState<Price[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);

  const { isAdmin: isEditorAdmin } = useAuth();
  const [addMealCtx, setAddMealCtx] = useState<(AddMealDayContext & { mealType?: MealType; recipeId?: string }) | null>(null);
  const [compositionMeal, setCompositionMeal] = useState<{ dayId: string; mealId: string } | null>(null);

  const tripKey = String(id ?? '');
  const [draftOverrides, setDraftOverrides] = useState<Record<string, ActualPriceDraft>>({});
  const [serverOverrides, setServerOverrides] = useState<Record<string, ActualPriceDraft>>({});
  const [shoppingEstimate, setShoppingEstimate] = useState<{ estimated: boolean; estimatedTotal: number } | undefined>();
  const [avgUnitPrices, setAvgUnitPrices] = useState<Record<string, number> | undefined>();
  const [amountOverrides, setAmountOverrides] = useState<Record<string, number>>({});
  const [grandLocal, setGrandLocal] = useState<{ pending: boolean; value: number | null }>({ pending: false, value: null });
  const [shoppingExcluded, setShoppingExcluded] = useState<Set<string>>(new Set());
  const [checklistBought, setChecklistBought] = useState<Set<string>>(new Set());
  const [clearedPrices, setClearedPrices] = useState<Set<string>>(new Set());
  const [actualQty, setActualQtyState] = useState<Record<string, ChecklistActual>>({});

  useEffect(() => {
    const sync = () => {
      setDraftOverrides(loadActualPrices(tripKey));
      setShoppingExcluded(loadExcluded(tripKey));
      setChecklistBought(loadBought(tripKey));
      setActualQtyState(loadActualQty(tripKey));
    };
    sync();
    return onTripStageChange(tripKey, sync);
  }, [tripKey]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void (async () => {
      const server = await getServerExclusions(String(id));
      if (cancelled || server.length === 0) return;
      const merged = new Set(loadExcluded(String(id)));
      let changed = false;
      for (const k of server) if (!merged.has(k)) { merged.add(k); changed = true; }
      if (changed) persistExcluded(String(id), merged);
    })();
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void (async () => {
      await refreshBoughtFromServer(String(id));
      const qty = await refreshActualQtyFromServer(String(id));
      if (!cancelled) {
        setChecklistBought(loadBought(String(id)));
        setActualQtyState(qty);
      }
    })();
    return () => {
      cancelled = true;
      forgetTripBoughtSyncState(String(id));
      forgetTripActualQtySyncState(String(id));
    };
  }, [id]);

  const [tripEdits, setTripEdits] = useState<TripIngredientEdit[]>([]);
  const [manualItems, setManualItems] = useState<TripManualItem[]>([]);
  const [products, setProducts] = useState<Ingredient[]>([]);
  const [sortSpec, setSortSpec] = useState<{ field: ShoppingSortField; dir: SortDir }>({ field: 'ingredientName', dir: 'asc' });
  const [manualCtx, setManualCtx] = useState<{ dayId: string | null; dayLabel?: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void hydrateChecklist(String(id))
      .catch(() => undefined)
      .then(() => {
        if (!cancelled) void loadData();
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const loadData = useTripLoadData({
    id, setReloading, setLoading, setError, setTrip, approvalsStale, setRecipes, setTripRecipes, setPrices,
    setTripEdits, setManualItems, setProducts, setServerOverrides, setShoppingEstimate, setAvgUnitPrices,
    setAmountOverrides, setGrandLocal, showError,
  });

  const toggleDay = (dayId: string) => {
    const next = new Set(expandedDays);
    if (next.has(dayId)) next.delete(dayId);
    else next.add(dayId);
    setExpandedDays(next);
  };


  const handleMealAdded = (meal: { id: string }, opts: { openComposition: boolean }) => {
    if (!addMealCtx) return;
    const dayId = addMealCtx.dayId;
    setAddMealCtx(null);
    if (meal.id.startsWith('local-meal-')) {
      const local = meal as unknown as import('../types').TripMeal;
      setTrip((prev) => prev ? { ...prev, days: prev.days?.map((d) => String(d.id) === String(dayId)
        ? { ...d, meals: sortMeals([...(d.meals ?? []), local]) } : d) } : prev);
      return;
    }
    void (async () => {
      invalidateApprovals();
      await loadData(true);
      if (opts.openComposition) setCompositionMeal({ dayId, mealId: meal.id });
    })();
  };

  const handleUpdateDayPeople = async (dayId: string, value?: number) => {
    if (!trip) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showInfo('Нет сети: изменить число участников дня можно после подключения');
      return;
    }
    const val = value ?? (dayPeopleOverride ? parseInt(dayPeopleOverride) : null);
    try {
      await api.put(`/trips/${trip.id}/days/${dayId}`, {
        peopleOverride: val ?? undefined
      });
      setEditingDay(null);
      setDayPeopleOverride('');
      invalidateApprovals();
      await loadData(true);
    } catch (err) {
      const e = err as { status?: number; error?: { status?: number }; detail?: string };
      console.error('Failed to update day:', err);
      showError(e?.detail || 'Не удалось обновить количество людей на день');
    }
  };

  const toggleShoppingExcluded = (key: string) => {
    const next = new Set(shoppingExcluded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    persistExcluded(tripKey, next);
    setShoppingExcluded(next);
    void (async () => {
      await enqueueTripEdit('shopping', tripKey, 'update', {
        items: [...next].map(parseExclusionKey),
      });
      if (await flushTripEdits()) {
        invalidateApprovals();
        await loadData(true);
      }
    })();
  };

  const handleDeleteManual = async (itemId: string, itemName: string) => {
    const ok = await confirm({
      title: `Удалить позицию «${itemName}»?`,
      confirmLabel: 'Удалить',
      message: <>Позиция уйдёт из закупки и чека, суммы пересчитаются. Отменить удаление будет нельзя.</>,
    });
    if (!ok) return;
    try {
      await deleteManualItem(String(id), itemId);
      await refreshManual();
    } catch (err) {
      if (isNetworkError(err)) {
        await deleteLocalManualItem(String(id), itemId);
        showInfo('Нет сети: позиция удалена локально и уйдёт при синхронизации');
        await refreshManual();
        return;
      }
      const e = err as { status?: number; error?: { status?: number }; detail?: string };
      showError(e?.detail || 'Не удалось удалить позицию');
    }
  };

  const { commitChecksGrand, commitCheckTotal, clearCheckPrice } = useCheckPriceActions({
    id, tripKey, checklistBought, setChecklistBought, setDraftOverrides, setClearedPrices, setGrandLocal, showError, loadData,
  });
  const effectiveOverrides = useMemo(() => {
    const merged: Record<string, ActualPriceDraft> = { ...serverOverrides, ...draftOverrides };
    clearedPrices.forEach((id) => { delete merged[id]; });
    return merged;
  }, [serverOverrides, draftOverrides, clearedPrices]);

  const view = trip
    ? deriveTripView({
        trip, recipes, tripRecipes, recipesMap, tripEdits, prices, manualItems,
        products, draftOverrides: effectiveOverrides, shoppingExcluded, checklistBought, sortSpec,
        shoppingEstimate,
        avgUnitPrices,
        amountOverrides,
        checksGrandTotal: grandLocal.pending ? grandLocal.value : undefined,
      })
    : null;

  useEffect(() => {
    if (!view) return;
    const currentKeyById = new Map<string, string>();
    for (const key of view.checklistRowIds) {
      const id = ingredientKeyOf(key);
      if (id && !currentKeyById.has(id)) currentKeyById.set(id, key);
    }
    const next = new Set<string>();
    let changed = false;
    for (const key of checklistBought) {
      const id = ingredientKeyOf(key);
      const current = currentKeyById.get(id);
      if (current == null) {
        next.add(key);
        continue;
      }
      next.add(current);
      if (current !== key) changed = true;
    }
    if (changed) {
      persistBought(tripKey, next);
      setChecklistBought(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- набор ключей, не массив
  }, [view?.checklistRowIds.join('|')]);

  const { toggleBought, commitActualQty, setAllBought } = useChecklistMarks({
    tripKey, view, checklistBought, setChecklistBought, setActualQtyState, clearCheckPrice,
  });


  useEffect(() => {
    if (!trip || addMealHandled.current) return;
    const dayId = searchParams.get('addMeal');
    if (!dayId) return;
    addMealHandled.current = true;
    const recipeId = searchParams.get('recipe') ?? undefined;
    const idx = (trip.days ?? []).findIndex((d) => String(d.id) === dayId);
    if (idx >= 0) {
      const d = trip.days![idx];
      setAddMealCtx({ dayId: String(d.id), dayDate: d.dayDate, dayIndex: idx, recipeId });
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('addMeal');
      next.delete('recipe');
      return next;
    }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip]);



  const { handleDeleteMeal, commitAmountOverride, reloadAfterConflict, refreshManual, handleSortField, handleMoveMeal, handleMoveManual } = useTripMutations({
    id, confirm, trip, setTrip, view, tripKey, invalidateApprovals, loadData, setAmountOverrides, setChecklistBought, setActualQtyState,
    setManualItems, setSortSpec,
  });

  return {
    id, trip, loading, error,
    activeTab, setActiveTab,
    expandedDays, editingDay, setEditingDay, dayPeopleOverride, setDayPeopleOverride,
    addMealCtx, setAddMealCtx, compositionMeal, setCompositionMeal,
    manualCtx, setManualCtx, isEditorAdmin,
    tripRecipes, manualItems, products, sortSpec,
    recipes, recipesMap, viewRecipeId, setViewRecipeId,
    checklistBought, actualQty, draftOverrides, shoppingExcluded,
    checklistRowIds: view?.checklistRowIds ?? [], reloading,
    view, confirmDialog,
    loadData, reloadInBackground: () => loadData(true),
    reloadAfterMenuEdit: () => { invalidateApprovals(); void loadData(true); },
    commitCheckTotal, commitChecksGrand,
    toggleDay, handleMealAdded, handleDeleteMeal, handleUpdateDayPeople,
    handleSortField, toggleShoppingExcluded, refreshManual, handleDeleteManual,
    handleMoveMeal, handleMoveManual,
    toggleBought, commitActualQty, setAllBought,
    commitAmountOverride,
    reloadAfterConflict,
  };
}
