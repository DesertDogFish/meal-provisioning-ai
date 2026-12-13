import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  applyResolution, deleteResolutionDecision, getAllProducts, getProductCategories,
  getResolutionDecisions, getResolutionReport, putResolutionDecision, runResolution,
  type ResolutionDecisionKind, type ResolutionProduct,
} from '../../api/resolution';
import { useToast } from '../../components/ToastProvider';
import {
  dropDecisionRow, markDecisionSynced, mergeServerDecisions, migrateLegacyDecisionKeys,
  pendingDecisions, readLocalDecisions, saveLocalDecision, tombstoneLocalDecision,
  type LocalDecisionSets,
} from '../../db/resolutionDecisions';
import type { ResolutionItem, ResolutionReport } from '../../types/resolution';
import { countResolution, itemsForTab, type ResolutionTab } from '../../utils/resolutionView';

/**
 * k1697: данные и состояние экрана «Разбор».
 *
 * Главное изменение против прежней версии: отложенные/«по вкусу»/отклонённые
 * решения живут не в localStorage, а в локальной БД (IndexedDB) и синкаются
 * на сервер. Решение владельца: данные разбора хранятся локально и уезжают
 * на сервер; экран работает офлайн, а нажатие не теряется.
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
}

const emptyDecisions = (): LocalDecisionSets => ({
  REJECTED: new Set(),
  DEFERRED: new Set(),
  TASTE: new Set(),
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
  /** k1614 P1: отчёт не загрузился — экран показывает ошибку с повтором, а не «всё разобрано». */
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ResolutionTab>('waiting');
  const [decisions, setDecisions] = useState<LocalDecisionSets>(emptyDecisions);
  const [createFor, setCreateFor] = useState<ResolutionItem | null>(null);
  /**
   * k2447: подтверждённые связи, новые сверху.
   *
   * Зачем отдельное состояние, а не «перечитаем отчёт»: после apply серверный
   * отчёт может ещё показывать AUTO_LINKED (ручная связь живёт в MANUAL-маппинге,
   * а прогон читает кэш RECIPE_TEXT). Нажатие не должно выглядеть «ничего не
   * сделала»: решение из ответа apply показываем сразу, отчёт догоняет позже.
   */
  const [confirmedLinks, setConfirmedLinks] = useState<ConfirmedLink[]>([]);

  /**
   * Дослать локальные решения на сервер и забрать серверные.
   *
   * Порядок важен: сначала pending, потом сервер. Если сделать наоборот, серверная
   * копия перетёрла бы ещё не отправленную локальную правку.
   * Ошибки глотаются осознанно: офлайн не должен уронить экран, а pending
   * останется в БД до следующей загрузки.
   */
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
      // 1) локальная БД первой: без сети экран не пустой
      await migrateLegacyDecisionKeys(LEGACY_KEYS);
      setDecisions(await readLocalDecisions());
      // 2) отчёт обязателен, справочник и категории — нет: без них «Разбор»
      // работает, а лист/форма покажут пустой список (сбой одного запроса не
      // должен превращать живой экран в «всё разобрано»).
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
      // 3) обмен решениями не блокирует показ отчёта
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

  // k2116: возврат в онлайн досылает очередь решений, не дожидаясь перезагрузки экрана.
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
      const tasted = decisions.TASTE.has(item.nameNorm);
      const mapped: ResolutionItem = {
        ...item,
        status: rejected ? 'REJECTED' : deferred ? 'DEFERRED' : item.status,
        similar: rejected ? [] : item.similar,
        toTaste: tasted || item.toTaste,
      };
      // k2447: решение, только что принятое человеком, важнее отставшего отчёта.
      // Отклонение сервера не перетираем: оно могло прийти из другого места.
      const link = byName.get(item.nameNorm);
      if (!link || mapped.status === 'RESOLVED' || mapped.status === 'REJECTED') return mapped;
      return {
        ...mapped,
        status: 'RESOLVED',
        suggestedIngredientId: link.ingredientId,
        suggestedIngredientName: link.ingredientName ?? mapped.suggestedIngredientName,
        similar: [],
        confidence: 1,
      };
    });
    // Новое сверху: только что подтверждённое не должно тонуть в хвосте «Связано».
    items.sort((a, b) =>
      (order.get(a.nameNorm) ?? Number.MAX_SAFE_INTEGER)
      - (order.get(b.nameNorm) ?? Number.MAX_SAFE_INTEGER));
    const resolved = items.filter((i) => i.status === 'RESOLVED').length;
    const autoLinked = items.filter((i) => i.status === 'AUTO_LINKED').length;
    // AUTO_LINKED входит в suggested — как аддитивная сводка бэкенда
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

  /**
   * Повторный разбор. `toastText` — текст тоста макета: мобильный экран шлёт
   * «Проверяем названия заново…» (m-resolution.html:67), веб — прежнюю сводку.
   */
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

  /**
   * Связать название с продуктом. `productName` — для тоста макета «X → Y»
   * (m-resolution.html:73); без него — прежний текст веба.
   */
  const handlePick = async (item: ResolutionItem, ingredientId: string | number, productName?: string) => {
    setBusy(true);
    try {
      await applyResolution(item.displayName, item.nameNorm, ingredientId);
      // k2447: связь показываем сразу из ответа apply. Серверный отчёт может
      // ещё отдавать AUTO_LINKED (ручная связь — в MANUAL-маппинге, а прогон
      // читает кэш RECIPE_TEXT), и тогда клик выглядел как «ничего не делает».
      const picked = products.find((p) => String(p.id) === String(ingredientId));
      setConfirmedLinks((prev) => [
        {
          nameNorm: item.nameNorm,
          ingredientId,
          ingredientName: productName ?? picked?.name ?? item.suggestedIngredientName ?? null,
        },
        ...prev.filter((link) => link.nameNorm !== item.nameNorm),
      ]);
      try {
        setReport(await getResolutionReport());
      } catch {
        // офлайн: подтверждённое уже на экране, отчёт перечитаем при следующей загрузке
      }
      for (const decision of ['DEFERRED', 'TASTE'] as ResolutionDecisionKind[]) {
        if (!decisions[decision].has(item.nameNorm)) continue;
        await tombstoneLocalDecision(item.nameNorm, decision);
        setDecisions((prev) => ({ ...prev, [decision]: withoutValue(prev[decision], item.nameNorm) }));
        try {
          await deleteResolutionDecision(item.nameNorm, decision);
          await dropDecisionRow(item.nameNorm, decision);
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

  /** Подтвердить AUTO_LINKED: связываем с предложенным продуктом (решение админа). */
  const handleConfirm = (item: ResolutionItem) => {
    if (item.suggestedIngredientId == null) {
      showError('У предложения нет продукта для связи');
      return;
    }
    void handlePick(item, item.suggestedIngredientId, item.suggestedIngredientName ?? undefined);
  };

  /**
   * Записать решение: локальная БД сразу, сервер — best effort.
   * При офлайне правда остаётся локальной (pending) и уйдёт при следующей загрузке.
   */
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

  const handleToggleTaste = (item: ResolutionItem) => {
    const on = !decisions.TASTE.has(item.nameNorm);
    void applyDecision(item, 'TASTE', on);
    showInfo(on
      ? `«${item.displayName}» — по вкусу: продукт в покупке, граммов нет`
      : `«${item.displayName}» вернулось в работу: количество снова нужно`);
  };

  const handleToggleDefer = (item: ResolutionItem) => {
    const on = !decisions.DEFERRED.has(item.nameNorm);
    void applyDecision(item, 'DEFERRED', on);
    if (on) showInfo(`«${item.displayName}» отложено`);
    else showSuccess(`«${item.displayName}» вернулось из отложенных`);
  };

  /** Отклонить связь: больше не предлагаем до «Вернуть в работу». */
  const handleReject = (item: ResolutionItem) => {
    void applyDecision(item, 'REJECTED', true);
    showInfo(`«${item.displayName}» отклонено`);
  };

  /** Вернуть отклонённое: снять решение и перечитать отчёт (сервер мог его пометить). */
  const handleUndoReject = async (item: ResolutionItem) => {
    await applyDecision(item, 'REJECTED', false);
    try {
      setReport(await getResolutionReport());
    } catch {
      // офлайн: карточка уже разотклонена локально
    }
    showSuccess(`«${item.displayName}» вернулось в работу`);
  };

  /**
   * После сохранения формы: обновить отчёт и связать созданный продукт.
   * P0: ищем в ПОЛНОМ справочнике (`getAllProducts`, пагинация), а не в первых
   * 200 — иначе созданный продукт «терялся» и связывание не срабатывало.
   */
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
    /** k1614: все строки отчёта — мобильный экран фильтрует табы сам (2 таба макета). */
    allItems: view?.items ?? [],
    runAgain, handlePick, handleConfirm, handleToggleTaste, handleToggleDefer,
    handleReject, handleUndoReject, handleCreated,
    /** Повтор загрузки для состояния ошибки. */
    reload: load,
    deferredCount: counts.deferred,
    decisionSets: decisions,
    /** k2447: nameNorm подтверждённых связей, новые сверху (порядок «новое сверху»). */
    recentlyLinked: confirmedLinks.map((link) => link.nameNorm),
  };
}
