/**
 * k1687 (R8): цены чеков этапа ④ - вынесено из useTripDetail.tsx.
 *
 * Поведение то же: локальный стейдж + серверный PUT price-overrides, офлайн - очередь,
 * 409 - откат локальной записи и false для сброса поля на экране.
 */
import type { Dispatch, SetStateAction } from 'react';

import { api } from '../../api/client';
import { deletePriceOverride } from '../../api/tripDetail';
import type { CheckRow } from '../../components/ChecksModel';
import { enqueueTripEdit, flushTripEdits } from '../../offline/tripEditsOffline';
import { saveChecksGrandLocal } from '../../offline/tripEditStaging';
import { checklistRowKey } from '../../utils/checklist';
import { unitFromTotal } from '../../utils/checkInput';
import { loadActualPrices, saveActualPrice, setBought as persistBought, type ActualPriceDraft } from '../../utils/tripStaging';

export interface CheckPriceDeps {
  id?: string;
  tripKey: string;
  checklistBought: Set<string>;
  setChecklistBought: Dispatch<SetStateAction<Set<string>>>;
  setDraftOverrides: Dispatch<SetStateAction<Record<string, ActualPriceDraft>>>;
  setClearedPrices: Dispatch<SetStateAction<Set<string>>>;
  setGrandLocal: Dispatch<SetStateAction<{ pending: boolean; value: number | null }>>;
  showError: (message: string) => void;
  loadData: (background?: boolean) => Promise<void>;
}

export function useCheckPriceActions({
  id, tripKey, checklistBought, setChecklistBought, setDraftOverrides, setClearedPrices, setGrandLocal, showError, loadData,
}: CheckPriceDeps) {
  const commitChecksGrand = async (amount: number | null) => {
    if (!id) return;
    const value = amount != null && Number.isFinite(amount) && amount > 0 ? amount : null;
    // offline-trip-edits: локально применяем сразу (view читает этот стейт),
    // затем PUT/DELETE; офлайн — очередь, при reload значение не потеряется.
    saveChecksGrandLocal(tripKey, value);
    setGrandLocal({ pending: true, value });
    await enqueueTripEdit(
      'checksGrand',
      tripKey,
      value == null ? 'delete' : 'update',
      value == null ? {} : { amount: value },
    );
    if (await flushTripEdits()) {
      // Успех: очередь пуста, сервер — источник истины (гидрация снимет pending).
      await loadData(true);
    }
  };

  /**
   * cleanup-п.5: фиксация факт-цены этапа ④ — сумма чека за позицию → цена за
   * единицу (Fix-3 п.5). Мутация живёт на странице: локальный стейдж (событие
   * перерисует ② без дублей) + серверный PUT price-overrides (best effort).
   * Fix-8 (п.6): факт не сбрасывается при изменении потребности — neededAt не пишем.
   *
   * k1714: возвращает false, когда сервер отклонил чек (409) и локальная запись
   * откачена, — экран «Чеки» по этому сигналу сбрасывает поле и итог. true
   * (или undefined у старых вызовов) = значение осталось: сохранено, в очереди
   * офлайн или сохранять нечего.
   */
  const commitCheckTotal = async (row: CheckRow, total: number | null): Promise<boolean> => {
    if (total == null || Number.isNaN(total)) {
      saveActualPrice(tripKey, row.ingredientId, null);
      setDraftOverrides(loadActualPrices(tripKey));
      setClearedPrices((prev) => {
        const next = new Set(prev);
        next.add(String(row.ingredientId));
        return next;
      });
    } else {
      setClearedPrices((prev) => {
        if (!prev.has(String(row.ingredientId))) return prev;
        const next = new Set(prev);
        next.delete(String(row.ingredientId));
        return next;
      });
      const unit = unitFromTotal(total, row.totalAmount);
      if (unit == null) return true; // нулевое количество — вводить некуда
      saveActualPrice(tripKey, row.ingredientId, { price: unit, total });
      // Пересобираем вью: без этого подтверждённая цена не меняла ни поле, ни итог.
      setDraftOverrides(loadActualPrices(tripKey));
    }
    // Владелец 07.11.2026: цена в «Чеках» = товар куплен -> отметка «Взято» в
    // чеклисте магазина. Пустая цена = «как будто её никогда не было»: снимаем
    // отметку, и строка возвращается к исходному виду («+ стоимость, ₽»).
    const boughtKey = checklistRowKey({ ingredientId: String(row.ingredientId), needed: row.totalAmount });
    const hasTotal = total != null && !Number.isNaN(total) && total > 0;
    const wantsBought = hasTotal;
    const boughtWasAdded = wantsBought && !checklistBought.has(boughtKey);
    if (checklistBought.has(boughtKey) !== wantsBought) {
      const next = new Set(checklistBought);
      if (wantsBought) next.add(boughtKey); else next.delete(boughtKey);
      persistBought(tripKey, next);
      setChecklistBought(next);
    }
    setDraftOverrides(loadActualPrices(tripKey));
    const unit = total == null || Number.isNaN(total) ? null : unitFromTotal(total, row.totalAmount);
    // offline-trip-edits: чек — тоже очередь. Онлайн отправляем сразу (нужен
    // статус 409 для отката), офлайн/сетевой сбой — в общую очередь.
    const queuePrice = () => enqueueTripEdit(
      'priceOverride',
      `${tripKey}/${row.ingredientId}`,
      unit == null ? 'delete' : 'update',
      unit == null ? {} : { actualPrice: unit, comment: 'чек' },
    );
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      await queuePrice();
      return true;
    }
    try {
      if (unit == null) {
        // k1644 (ревью п.3): пустой чек (и позиция без количества) снимаются
        // УДАЛЕНИЕМ оверрайда. PUT с `actualPrice:null` бэкенд отклоняет
        // (409/400), строка остаётся и после reload чек возвращался. DELETE 204.
        await deletePriceOverride(tripKey, row.ingredientId);
        return true;
      }
      await api.put(`/trips/${tripKey}/price-overrides/${row.ingredientId}`, {
        actualPrice: unit,
        comment: 'чек',
      });
      return true;
    } catch (err) {
      // P0 10.12.2026: сервер может отклонить чек — позиция исключена из закупки
      // (409 EXCLUDED_FROM_SHOPPING), и он всё равно не считался бы. Показываем
      // причину и откатываем локальную запись: иначе поле врало бы о сохранении
      // (а «куплено» висело бы без чека).
      const e = err as { status?: number; error?: { status?: number; detail?: string }; detail?: string };
      const status = Number(e?.status ?? e?.error?.status);
      if (status === 409) {
        saveActualPrice(tripKey, row.ingredientId, null);
        setDraftOverrides(loadActualPrices(tripKey));
        setClearedPrices((prev) => {
          const next = new Set(prev);
          next.add(String(row.ingredientId));
          return next;
        });
        if (boughtWasAdded) {
          const next = new Set(checklistBought);
          next.delete(boughtKey);
          persistBought(tripKey, next);
          setChecklistBought(next);
        }
        showError(e?.error?.detail || e?.detail || 'Чек не сохранён: позиция исключена из закупки');
        return false;
      }
      /* сеть/нет роута — локальный стейдж сохранён, правка уходит в очередь и
         отправится при связи (а не потеряется, как раньше) */
      await queuePrice();
      return true;
    }
  };

  /**
   * Владелец 07.11.2026: сняли отметку «взято» в Магазине — цена в «Чеках»
   * тоже должна слететь (товар не куплен, значит и чека нет).
   */
  const clearCheckPrice = (ingredientId: string) => {
    saveActualPrice(tripKey, ingredientId, null);
    setClearedPrices((prev) => {
      const next = new Set(prev);
      next.add(ingredientId);
      return next;
    });
    setDraftOverrides(loadActualPrices(tripKey));
    // k1644 (ревью п.3): снятие цены = удаление оверрайда (DELETE 204), а не
    // PUT {actualPrice:null} — иначе бэкенд отвечал 409/400 и чек возвращался
    // после reload. offline-trip-edits: офлайн — очередь, не теряем правку.
    void (async () => {
      await enqueueTripEdit('priceOverride', `${tripKey}/${ingredientId}`, 'delete', {});
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        if (await flushTripEdits()) await loadData(true);
      }
    })();
  };

  return { commitChecksGrand, commitCheckTotal, clearCheckPrice };
}
