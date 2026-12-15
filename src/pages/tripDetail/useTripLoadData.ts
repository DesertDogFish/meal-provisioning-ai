/**
 * k1687 (R8): загрузка данных похода - вынесено из useTripDetail.tsx.
 *
 * Один пайплайн на страницу/отчёт/печать (utils/tripLoader); ответ старой загрузки
 * не гасит спиннер нового экрана; ошибка показывается поверх читаемой страницы.
 */
import type { Dispatch, SetStateAction } from 'react';

import type { TripIngredientEdit } from '../../api/tripEdits';
import type { TripManualItem } from '../../api/tripManualItems';
import { hydrateAmountOverrides, hydrateChecksGrand } from '../../offline/tripEditStaging';
import type { Ingredient } from '../../types';
import type { Price, Recipe, Trip } from '../../types/tripDetail';
import { loadTripBundle } from '../../utils/tripLoader';
import type { ActualPriceDraft } from '../../utils/tripStaging';

export interface TripLoadDeps {
  id?: string;
  setReloading: Dispatch<SetStateAction<boolean>>;
  setLoading: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string | null>>;
  setTrip: Dispatch<SetStateAction<Trip | null>>;
  approvalsStale: { current: boolean };
  setRecipes: Dispatch<SetStateAction<Recipe[]>>;
  setTripRecipes: Dispatch<SetStateAction<Recipe[]>>;
  setPrices: Dispatch<SetStateAction<Price[]>>;
  setTripEdits: Dispatch<SetStateAction<TripIngredientEdit[]>>;
  setManualItems: Dispatch<SetStateAction<TripManualItem[]>>;
  setProducts: Dispatch<SetStateAction<Ingredient[]>>;
  setServerOverrides: Dispatch<SetStateAction<Record<string, ActualPriceDraft>>>;
  setShoppingEstimate: Dispatch<SetStateAction<{ estimated: boolean; estimatedTotal: number } | undefined>>;
  setAvgUnitPrices: Dispatch<SetStateAction<Record<string, number> | undefined>>;
  setAmountOverrides: Dispatch<SetStateAction<Record<string, number>>>;
  setGrandLocal: Dispatch<SetStateAction<{ pending: boolean; value: number | null }>>;
  showError: (message: string) => void;
}

export function useTripLoadData({
  id, setReloading, setLoading, setError, setTrip, approvalsStale, setRecipes, setTripRecipes, setPrices,
  setTripEdits, setManualItems, setProducts, setServerOverrides, setShoppingEstimate, setAvgUnitPrices,
  setAmountOverrides, setGrandLocal, showError,
}: TripLoadDeps) {
  const loadData = async (background = false) => {
    const requestedId = String(id ?? '');
    const stillCurrent = () => String(id ?? '') === requestedId;
    if (background) setReloading(true);
    try {
      if (!background) setLoading(true);
      setError(null);
      const b = await loadTripBundle(String(id), { withProducts: true });
      if (b.fromCache) console.warn('[trip] данные похода из локального кэша (нет сети)');
      if (!stillCurrent()) return;
      if (b.fromCache) {
        setTrip((prev) => (prev
          ? { ...b.trip, menuApproved: prev.menuApproved, shoppingApproved: prev.shoppingApproved }
          : b.trip));
      } else {
        setTrip(b.trip);
        approvalsStale.current = false;
      }
      setRecipes(b.recipes);
      setTripRecipes(b.tripRecipes);
      setPrices(b.prices);
      setTripEdits(b.tripEdits);
      setManualItems(b.manualItems);
      setProducts(b.products);
      setServerOverrides(b.serverOverrides);
      setShoppingEstimate(b.shoppingEstimate);
      setAvgUnitPrices(b.avgUnitPrices);
      const amounts = await hydrateAmountOverrides(String(id), b.amountOverrides ?? {});
      const grand = await hydrateChecksGrand(String(id), b.trip.checksGrandTotal ?? null);
      if (!stillCurrent()) return;
      setAmountOverrides(amounts.values);
      setGrandLocal(grand);
    } catch (err) {
      if (!stillCurrent()) return;
      approvalsStale.current = true;
      const e = err as { status?: number; error?: { status?: number }; detail?: string };
      console.error('Failed to load trip:', err);
      const status = Number(e?.status ?? e?.error?.status);
      const notFound = status === 404;
      const message = notFound ? 'Поход не найден или недоступен' : 'Не удалось загрузить данные';
      if (!background) setError(message);
      showError(notFound ? message : (e?.detail || 'Не удалось загрузить данные похода'));
    } finally {
      if (stillCurrent()) {
        setLoading(false);
        setReloading(false);
      }
    }
  };

  return loadData;
}
