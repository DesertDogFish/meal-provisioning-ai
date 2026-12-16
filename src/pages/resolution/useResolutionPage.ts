import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  applyResolution, deleteResolutionDecision, getAllProducts, getProductCategories,
  getResolutionDecisions, getResolutionReport, putResolutionDecision, runResolution,
  type ResolutionDecisionKind, type ResolutionProduct,
} from '../../api/resolution';
import { useToast } from '../../components/ToastProvider';
import {
  dropDecisionRow, markDecisionSynced, mergeServerDecisions, migrateLegacyDecisionKeys,
  pendingDecisions, purgeLegacyTasteDecisions, readLocalDecisions, saveLocalDecision,
  tombstoneLocalDecision, type LocalDecisionSets,
} from '../../db/resolutionDecisions';
import type { ResolutionItem, ResolutionReport } from '../../types/resolution';
import { countResolution, itemsForTab, type ResolutionTab } from '../../utils/resolutionView';

/**
 * k1697: данные и состояние экрана «Разбор».
 *
 * Главное изменение против прежней версии: отложенные/отклонённые решения
 * живут не в localStorage, а в локальной БД (IndexedDB) и синкаются на сервер.
 * Решение владельца: данные разбора хранятся локально и уезжают на сервер;
 * экран работает офлайн, а нажатие не теряется. k2484: решения «по вкусу»
 * больше нет — количество 0, продукт присутствует.
 */

/** Старые localStorage-ключи: переносим в локальную БД один раз. */
const LEGACY_KEYS = [
  'provision.resolution.deferred',
  'pv-resolution-deferred',
  'pv-resolution-taste',
];

/** Подтверждённая в этой сессии связь: экран показывает её сразу, не дожидаясь отчёта. */
interface ConfirmedLink {
  nameNorm: string;
  ingredientId: string | number;
  ingredientName: string | null;
  /** Когда связь подтверждена в этой сессии (ISO) - до перечитывания отчёта. */
  decidedAt: string;
}

const emptyDecisions = (): LocalDecisionSets => ({
  REJECTED: new Set(),
  DEFERRED: new Set(),
});

const withValue = (set: Set<string>, key: string): Set<string> => {
  const next = new Set(set);
  next.add(key);
  return next;
};

const withoutValue = (set: Set<string>, key: string): Set<string> => {
  const next = new Set(set);
  next.delete(key);
  return next;
};

export function useResolutionPage() {
  const { showError, showSuccess, showInfo } = useToast();
  const [report, setReport] = useState<ResolutionReport | null>(null);
  const [products, setProducts] = useState<ResolutionProduct[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ResolutionTab>('waiting');
  const [decisions, setDecisions] = useState<LocalDecisionSets>(emptyDecisions);
  const [createFor, setCreateFor] = useState<ResolutionItem | null>(null);
  const [confirmedLinks, setConfirmedLinks] = useState<ConfirmedLink[]>([]);

  const syncDecisions = useCallback(async () => {
    try {
      for (const row of await pendingDecisions()) {
        try {
          if (row.syncStatus === 'deleted') {
            await deleteResolutionDecision(row.nameNorm, row.decision);
            await dropDecisionRow(row.nameNorm, row.decision);
          } else {
            await putResolutionDecision(row.nameNorm, row.externalName, row.decision);
            await markDecisionSynced(row.nameNorm, row.decision);
          }
        } catch {
          // офлайн/401: строка остаётся pending/deleted, повторим в следующий раз
        }
      }
      await mergeServerDecisions(await getResolutionDecisions());
      setDecisions(await readLocalDecisions());
    } catch {
      // сервер недоступен: работаем на локальной БД, это и есть offline-first
    }
  }, []);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      await migrateLegacyDecisionKeys(LEGACY_KEYS);
      await purgeLegacyTasteDecisions();
      setDecisions(await readLocalDecisions());
      const [rep, prods, cats] = await Promise.allSettled([
        getResolutionReport(),
        getAllProducts(),
        getProductCategories(),
      ]);
      if (rep.status === 'rejected') throw rep.reason;
      setReport(rep.value);
      setProducts(prods.status === 'fulfilled' ? prods.value : []);
      setCategories(cats.status === 'fulfilled' ? cats.value : []);
      setError(null);
      void syncDecisions();
    } catch (err: unknown) {
      const message = err instanceof Error && err.message ? err.message : 'Не удалось загрузить разбор';
      setError(message);
      showError(message);
    } finally {
      setLoading(false);
    }
  }, [showError, syncDecisions]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onOnline = () => { void syncDecisions(); };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [syncDecisions]);

  const view = useMemo<ResolutionReport | null>(() => {
    if (!report) return null;
    const byName = new Map(confirmedLinks.map((link) => [link.nameNorm, link]));
    const order = new Map(confirmedLinks.map((link, index) => [link.nameNorm, index]));
    const items: ResolutionItem[] = report.items.map((item) => {
      const rejected = decisions.REJECTED.has(item.nameNorm);
      const deferred = decisions.DEFERRED.has(item.nameNorm);
      const mapped: ResolutionItem = {
        ...item,
        status: rejected ? 'REJECTED' : deferred ? 'DEFERRED' : item.status,
        similar: rejected ? [] : item.similar,
      };
      const link = byName.get(item.nameNorm);
      // Время из отчёта точнее; только что связанное показывает своё, пока отчёт не перечитан.
      const withDecidedAt = link && !mapped.decidedAt
        ? { ...mapped, decidedAt: link.decidedAt }
        : mapped;
      if (!link || mapped.status === 'RESOLVED' || mapped.status === 'REJECTED') return withDecidedAt;
      return {
        ...withDecidedAt,
        status: 'RESOLVED',
        suggestedIngredientId: link.ingredientId,
        suggestedIngredientName: link.ingredientName ?? mapped.suggestedIngredientName,
        similar: [],
        confidence: 1,
      };
    });
    items.sort((a, b) =>
      (order.get(a.nameNorm) ?? Number.MAX_SAFE_INTEGER)
      - (order.get(b.nameNorm) ?? Number.MAX_SAFE_INTEGER));
    const resolved = items.filter((i) => i.status === 'RESOLVED').length;
    const autoLinked = items.filter((i) => i.status === 'AUTO_LINKED').length;
    const suggested = items.filter((i) => i.status === 'SUGGESTED' || i.status === 'AUTO_LINKED').length;
    const unresolved = items.filter((i) => i.status === 'UNRESOLVED').length;
    const rejected = items.filter((i) => i.status === 'REJECTED').length;
    const deferredCount = items.filter((i) => i.status === 'DEFERRED').length;
    const denom = items.length - deferredCount;
    return {
      summary: {
        total: denom,
        resolved,
        suggested,
        unresolved,
        rejected,
        deferred: deferredCount,
        autoLinked,
        percentResolved: denom === 0 ? 100 : Math.round((resolved * 100) / denom),
      },
      items,
    };
  }, [report, decisions, confirmedLinks]);

  const counts = useMemo(() => countResolution(view), [view]);
  const items = useMemo(() => itemsForTab(view, tab), [view, tab]);

  const runAgain = async (toastText?: string) => {
    setBusy(true);
    try {
      const r = await runResolution(true);
      setReport(r);
      setError(null);
      showSuccess(toastText ?? `Разбор выполнен: решено ${r.summary.resolved} из ${r.summary.total}`);
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Разбор не удался');
    } finally {
      setBusy(false);
    }
  };

  const handlePick = async (item: ResolutionItem, ingredientId: string | number, productName?: string) => {
    setBusy(true);
    try {
      await applyResolution(item.displayName, item.nameNorm, ingredientId);
      const picked = products.find((p) => String(p.id) === String(ingredientId));
      setConfirmedLinks((prev) => [
        {
          nameNorm: item.nameNorm,
          ingredientId,
          ingredientName: productName ?? picked?.name ?? item.suggestedIngredientName ?? null,
          decidedAt: new Date().toISOString(),
        },
        ...prev.filter((link) => link.nameNorm !== item.nameNorm),
      ]);
      try {
        setReport(await getResolutionReport());
      } catch {
        // офлайн: подтверждённое уже на экране, отчёт перечитаем при следующей загрузке
      }
      if (decisions.DEFERRED.has(item.nameNorm)) {
        await tombstoneLocalDecision(item.nameNorm, 'DEFERRED');
        setDecisions((prev) => ({ ...prev, DEFERRED: withoutValue(prev.DEFERRED, item.nameNorm) }));
        try {
          await deleteResolutionDecision(item.nameNorm, 'DEFERRED');
          await dropDecisionRow(item.nameNorm, 'DEFERRED');
        } catch {
          // офлайн: томбстоун отправится при следующей загрузке
        }
      }
      showSuccess(productName
        ? `${item.displayName} → ${productName}`
        : `«${item.displayName}» связано — граммы попадут в расчёт покупки`);
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Не удалось применить');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = (item: ResolutionItem) => {
    if (item.suggestedIngredientId == null) {
      showError('У предложения нет продукта для связи');
      return;
    }
    void handlePick(item, item.suggestedIngredientId, item.suggestedIngredientName ?? undefined);
  };

  const applyDecision = async (item: ResolutionItem, decision: ResolutionDecisionKind, on: boolean) => {
    if (on) {
      await saveLocalDecision(item.nameNorm, item.displayName, decision);
      setDecisions((prev) => ({ ...prev, [decision]: withValue(prev[decision], item.nameNorm) }));
    } else {
      await tombstoneLocalDecision(item.nameNorm, decision);
      setDecisions((prev) => ({ ...prev, [decision]: withoutValue(prev[decision], item.nameNorm) }));
    }
    try {
      if (on) {
        await putResolutionDecision(item.nameNorm, item.displayName, decision);
        await markDecisionSynced(item.nameNorm, decision);
      } else {
        await deleteResolutionDecision(item.nameNorm, decision);
        await dropDecisionRow(item.nameNorm, decision);
      }
    } catch {
      showInfo('Сохранено локально — отправим, когда появится связь');
    }
  };

  const handleToggleDefer = (item: ResolutionItem) => {
    const on = !decisions.DEFERRED.has(item.nameNorm);
    void applyDecision(item, 'DEFERRED', on);
    if (on) showInfo(`«${item.displayName}» отложено`);
    else showSuccess(`«${item.displayName}» вернулось из отложенных`);
  };

  const handleReject = (item: ResolutionItem) => {
    void applyDecision(item, 'REJECTED', true);
    showInfo(`«${item.displayName}» отклонено`);
  };

  const handleUndoReject = async (item: ResolutionItem) => {
    await applyDecision(item, 'REJECTED', false);
    try {
      setReport(await getResolutionReport());
    } catch {
      // офлайн: карточка уже разотклонена локально
    }
    showSuccess(`«${item.displayName}» вернулось в работу`);
  };

  const handleCreated = async (it: ResolutionItem) => {
    setCreateFor(null);
    try {
      const [fresh, rep] = await Promise.all([getAllProducts(), getResolutionReport()]);
      setProducts(fresh);
      setReport(rep);
      const created = fresh.find((p) => p.name === it.displayName);
      if (created) await handlePick(it, created.id, created.name);
      else showInfo('Продукт создан — свяжите его кнопкой «Связать»');
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Продукт создан, но связать не удалось');
    }
  };

  return {
    loading, busy, error, tab, setTab, counts, items, products, categories, createFor, setCreateFor,
    allItems: view?.items ?? [],
    runAgain, handlePick, handleConfirm, handleToggleDefer,
    handleReject, handleUndoReject, handleCreated,
    reload: load,
    deferredCount: counts.deferred,
    decisionSets: decisions,
    recentlyLinked: confirmedLinks.map((link) => link.nameNorm),
  };
}
