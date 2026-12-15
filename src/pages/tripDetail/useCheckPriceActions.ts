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
    saveChecksGrandLocal(tripKey, value);
    setGrandLocal({ pending: true, value });
    await enqueueTripEdit(
      'checksGrand',
      tripKey,
      value == null ? 'delete' : 'update',
      value == null ? {} : { amount: value },
    );
    if (await flushTripEdits()) {
      await loadData(true);
    }
  };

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
      if (unit == null) return true;
      saveActualPrice(tripKey, row.ingredientId, { price: unit, total });
      setDraftOverrides(loadActualPrices(tripKey));
    }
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
        await deletePriceOverride(tripKey, row.ingredientId);
        return true;
      }
      await api.put(`/trips/${tripKey}/price-overrides/${row.ingredientId}`, {
        actualPrice: unit,
        comment: 'чек',
      });
      return true;
    } catch (err) {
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
      await queuePrice();
      return true;
    }
  };

  const clearCheckPrice = (ingredientId: string) => {
    saveActualPrice(tripKey, ingredientId, null);
    setClearedPrices((prev) => {
      const next = new Set(prev);
      next.add(ingredientId);
      return next;
    });
    setDraftOverrides(loadActualPrices(tripKey));
    void (async () => {
      await enqueueTripEdit('priceOverride', `${tripKey}/${ingredientId}`, 'delete', {});
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        if (await flushTripEdits()) await loadData(true);
      }
    })();
  };

  return { commitChecksGrand, commitCheckTotal, clearCheckPrice };
}
