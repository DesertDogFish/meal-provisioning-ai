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
    // k201: ответ старой загрузки (другой поход/устаревшая перечитка) не должен
    // ни гасить спиннер нового экрана, ни выставлять ему ошибку.
    const requestedId = String(id ?? '');
    const stillCurrent = () => String(id ?? '') === requestedId;
    if (background) setReloading(true);
    try {
      if (!background) setLoading(true);
      setError(null);
      // cleanup-п.6: ЕДИНЫЙ загрузчик данных похода (utils/tripLoader) —
      // те же запросы, что и у отчёта/печати; один пайплайн на три потребителя.
      const b = await loadTripBundle(String(id), { withProducts: true });
      // k332: бандл поднят из локального кэша (сервер не ответил) — данные есть,
      // ошибку/тост не показываем: страница читаемая, только данные прошлой сессии.
      if (b.fromCache) console.warn('[trip] данные похода из локального кэша (нет сети)');
      if (!stillCurrent()) return;
      // P2: кэш (k332) может содержать СТАРОЕ подтверждение, а правка его уже
      // сняла. Флаги из кэша не перебивают локальные, и состояние остаётся
      // stale — следующий переход вперёд всё равно отправит POST.
      if (b.fromCache) {
        setTrip((prev) => (prev
          ? { ...b.trip, menuApproved: prev.menuApproved, shoppingApproved: prev.shoppingApproved }
          : b.trip));
      } else {
        setTrip(b.trip);
        // Сервер отдал актуальный поход — расхождение флагов снято.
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
      // k1681/offline-trip-edits: правки количества и общая сумма чека — с
      // учётом ещё не досланных локальных изменений (очередь).
      const amounts = await hydrateAmountOverrides(String(id), b.amountOverrides ?? {});
      const grand = await hydrateChecksGrand(String(id), b.trip.checksGrandTotal ?? null);
      if (!stillCurrent()) return;
      setAmountOverrides(amounts.values);
      setGrandLocal(grand);
    } catch (err) {
      if (!stillCurrent()) return;
      // Перечитка не удалась — состояние флагов больше не гарантировано:
      // следующий переход вперёд обязан перепроверить/выставить подтверждение.
      approvalsStale.current = true;
      const e = err as { status?: number; error?: { status?: number }; detail?: string };
      console.error('Failed to load trip:', err);
      // ЗАДАЧА 3: тост; устаревшие данные не сбрасываем намеренно —
      // показываем ошибку поверх, страница похода остаётся читаемой.
      // KB-34 (UX-осмотр 31.10, п.11): чужой поход неотличим от несуществующего —
      // 404 (mock-паритет с TripService). Текст для 404 свой и на RU: detail из
      // ProblemDetail английский («Trip 77 not found»), показывать его нельзя.
      // status живёт в корне (mock бросает плоский объект) и в err.error (real:
      // ApiClientError оборачивает ProblemDetail) — учитываем оба.
      const status = Number(e?.status ?? e?.error?.status);
      const notFound = status === 404;
      const message = notFound ? 'Поход не найден или недоступен' : 'Не удалось загрузить данные';
      // Фоновая перечитка (после правки) не должна гасить уже показанный экран:
      // данные на экране остаются, пользователь видит только тост. Иначе при
      // упавшем GET (P2) пропадали кнопки стадий и переход был невозможен.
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
