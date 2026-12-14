/**
 * k1687 (R8): мутации страницы похода - вынесено из useTripDetail.tsx.
 *
 * Удаление приёма, правка количества (②) и перечитка после 409. Тосты и диалог
 * подтверждения берутся своими хуками - наружу торчат только данные.
 */
import type { Dispatch, SetStateAction } from 'react';

import { api } from '../../api/client';
import type { ConfirmOptions } from '../../components/ConfirmDialog';
import { useToast } from '../../components/ToastProvider';
import { deleteLocalMeal } from '../../offline/tripLocalActions';
import { readCachedTripDetail } from '../../offline/tripDetailCache';
import { enqueueTripEdit, flushTripEdits } from '../../offline/tripEditsOffline';
import { saveAmountOverrideLocal } from '../../offline/tripEditStaging';
import type { Trip } from '../../types/tripDetail';
import { toProductUnit } from '../../utils/checkUnits';
import { deriveTripView } from '../../utils/tripDerived';
import { loadBought, refreshActualQtyFromServer, refreshBoughtFromServer, type ChecklistActual } from '../../utils/tripStaging';
import { nextDir, type SortDir } from '../../utils/rowSort';
import { moveBetweenDays, moveManualItem } from '../../utils/menuDrag';
import { getManualItems, type TripManualItem } from '../../api/tripManualItems';
import type { ShoppingSortField } from '../../types/tripDetail';

export interface TripMutationsDeps {
  id?: string;
  // диалог подтверждения принадлежит странице (она его рендерит) - передаём её confirm,
  // а не создаём второй useConfirm с невидимым диалогом.
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  trip: Trip | null;
  setTrip: Dispatch<SetStateAction<Trip | null>>;
  view: ReturnType<typeof deriveTripView> | null;
  tripKey: string;
  invalidateApprovals: () => void;
  loadData: (background?: boolean) => Promise<void>;
  setAmountOverrides: Dispatch<SetStateAction<Record<string, number>>>;
  setChecklistBought: Dispatch<SetStateAction<Set<string>>>;
  setActualQtyState: Dispatch<SetStateAction<Record<string, ChecklistActual>>>;
  setManualItems: Dispatch<SetStateAction<TripManualItem[]>>;
  setSortSpec: Dispatch<SetStateAction<{ field: ShoppingSortField; dir: SortDir }>>;
}

export function useTripMutations({
  id, confirm, trip, setTrip, view, tripKey, invalidateApprovals, loadData,
  setAmountOverrides, setChecklistBought, setActualQtyState, setManualItems, setSortSpec,
}: TripMutationsDeps) {
  const { showError, showInfo } = useToast();

  const handleDeleteMeal = async (dayId: string, mealId: string, mealName: string, dayDate: string) => {
    if (!trip) return;
    // Fix-6 (п.7): приём пищи — ядро плана; удаление пересчитывает всё
    const ok = await confirm({
      title: 'Убрать позицию?',
      confirmLabel: 'Убрать блюдо',
      cancelLabel: 'Оставить',
      tone: 'danger',
      message: (
        <>
          <b>{mealName}</b> будет убрано из списка приёмов. Само блюдо останется в справочнике — вернуть можно через «Добавить блюдо».
        </>
      ),
    });
    if (!ok) return;
    // k2938: после локального переноса строка показывается в другом дне, а на сервере
    // всё ещё лежит в исходном — DELETE с новым dayId даёт 404. Берём день по id блюда
    // (tripDayId после переноса не меняется), dayId из UI остаётся запасным.
    const movedMeal = trip.days?.flatMap((d) => d.meals ?? []).find((m) => String(m.id) === String(mealId));
    const serverDayId = String(movedMeal?.tripDayId ?? dayId);
    try {
      await api.del(`/trips/${trip.id}/days/${serverDayId}/meals/${mealId}`);
      invalidateApprovals(); // k1681: удаление приёма снимает подтверждение
      await loadData(true); // transparency-п.5: фоновая перечитка
    } catch (err) {
      const e = err as { status?: number; error?: { status?: number }; detail?: string };
      // k941: офлайн-удаление — сразу из локального state и в очередь, без перечитки.
      if ((e?.status ?? e?.error?.status) == null) {
        await deleteLocalMeal(trip.id, serverDayId, mealId);
        // Убираем строку из того дня, где она сейчас показана (после переноса это не serverDayId).
        setTrip((prev) => prev ? { ...prev, days: prev.days?.map((d) =>
          ({ ...d, meals: (d.meals ?? []).filter((m) => String(m.id) !== String(mealId)) })) } : prev);
        showInfo('Нет сети: приём удалён локально и уйдёт при синхронизации');
        return;
      }
      console.error('Failed to delete meal:', err);
      showError(e?.detail || 'Не удалось удалить приём пищи');
    }
  };

  const commitAmountOverride = (ingredientId: string, value: { amount: number; unit: string } | null) => {
    const key = String(ingredientId);
    let amount: number | null = null;
    if (value != null && Number.isFinite(value.amount) && value.amount >= 0) {
      // k1651 (P1): в ② единицу можно переключить (кг↔г), но сервер и view
      // работают в УЧЁТНОЙ единице продукта. «200 г» → 0,2 кг: иначе в закупку
      // уходило 200 кг и «Итог» раздувался до сотен тысяч рублей.
      const productUnit = view?.shoppingAll.find(i => String(i.ingredientId) === key)?.unit
        ?? view?.includedShoppingFinal.find(i => String(i.ingredientId) === key)?.unit;
      const converted = productUnit ? toProductUnit(value.amount, value.unit, productUnit) : value.amount;
      if (converted == null) {
        showError(`Не удалось пересчитать количество: «${value.unit}» несовместимы с учётной единицей продукта`);
        return;
      }
      amount = converted;
    }
    saveAmountOverrideLocal(tripKey, key, amount);
    setAmountOverrides((prev) => {
      const next = { ...prev };
      if (amount == null) delete next[key];
      else next[key] = amount;
      return next;
    });
    void (async () => {
      await enqueueTripEdit(
        'amountOverride',
        `${tripKey}/${key}`,
        amount == null ? 'delete' : 'update',
        amount == null ? {} : { amount },
      );
      if (await flushTripEdits()) {
        invalidateApprovals(); // k1681: правка количества меняет закупку
        await loadData(true);
      }
    })();
  };

  const reloadAfterConflict = async () => {
    await loadData(true);
    if (!id) return;
    // BL-27: серверные наборы «взято» и факт количества живут вне trip-бандла —
    // после 409 их тоже надо перечитать, иначе диалог закроется со старыми данными.
    await refreshBoughtFromServer(String(id));
    const qty = await refreshActualQtyFromServer(String(id));
    setChecklistBought(loadBought(String(id)));
    setActualQtyState(qty);
  };

  /** U40: перечитать ручные позиции после добавления/удаления. */
  const refreshManual = async () => {
    try {
      setManualItems(await getManualItems(String(id)));
      invalidateApprovals(); // k1681: ручная позиция входит в закупку
    } catch {
      // k941: офлайн — показываем локально применённые позиции из кэша.
      const cached = readCachedTripDetail(String(id));
      if (cached) setManualItems(cached.bundle.manualItems ?? []);
    }
  };

  /**
   * k2938: блюдо переставлено в меню (день и место).
   *
   * Пока это локальная перестановка: порядок в дне и перенос между днями на бэке
   * не спроектированы (tasks/trip-menu-dnd.md §7) — серверных вызовов здесь нет,
   * после перезагрузки меню вернётся к серверному порядку. Когда контракт появится,
   * меняется только этот обработчик: компоненты уже отдают день и строку вставки.
   */
  const handleMoveMeal = (mealId: string, toDayId: string, beforeMealId: string | null) => {
    setTrip((prev) => {
      if (!prev?.days) return prev;
      const groups = prev.days.map((d) => ({ id: String(d.id), items: d.meals ?? [] }));
      const next = moveBetweenDays(groups, String(mealId), { dayId: String(toDayId), beforeId: beforeMealId });
      if (!next) return prev;
      const byDay = new Map(next.map((g) => [g.id, g.items]));
      return {
        ...prev,
        // tripDayId НЕ переписываем на локальный день: это серверный адрес строки,
        // по нему идут DELETE и офлайн-очередь, пока перенос на бэке не сделан (k3059).
        days: prev.days.map((d) => ({ ...d, meals: byDay.get(String(d.id)) ?? [] })),
      };
    });
  };

  /** k2938: продукт переставлен между днями (тоже локально, до контракта на сервере). */
  const handleMoveManual = (itemId: string, toDayId: string, beforeItemId: string | null) => {
    setManualItems((prev) => moveManualItem(prev, String(itemId), { dayId: String(toDayId), beforeId: beforeItemId }) ?? prev);
  };

  /** U26: клик по заголовку таблицы — то же поле меняет направление, другое — asc. */
  const handleSortField = (field: ShoppingSortField) => {
    setSortSpec(prev => prev.field === field
      ? { field, dir: nextDir(prev.dir) }
      : { field, dir: 'asc' });
  };

  return { handleDeleteMeal, commitAmountOverride, reloadAfterConflict, refreshManual, handleSortField, handleMoveMeal, handleMoveManual };
}
