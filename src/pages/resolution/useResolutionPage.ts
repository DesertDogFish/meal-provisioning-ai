import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  applyResolution, getAllProducts, getProductCategories, getResolutionReport, readDeferred, runResolution,
  writeDeferred, type ResolutionProduct,
} from '../../api/resolution';
import { useToast } from '../../components/ToastProvider';
import type { ResolutionItem, ResolutionReport } from '../../types/resolution';
import { countResolution, itemsForTab, type ResolutionTab } from '../../utils/resolutionView';

const TASTE_KEY = 'pv-resolution-taste';
const DEFERRED_KEY = 'pv-resolution-deferred';

function readKeySet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === 'string' && x.length > 0));
  } catch { return new Set(); }
}

function writeKeySet(key: string, values: Set<string>): void {
  try {
    if (values.size === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify([...values]));
  } catch { /* приватный режим */ }
}

/** k1193: данные/состояние «Разбора», вынесенные из страницы. */
export function useResolutionPage() {
  const { showError, showSuccess, showInfo } = useToast();
  const [report, setReport] = useState<ResolutionReport | null>(null);
  const [products, setProducts] = useState<ResolutionProduct[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  /** k1614 P1: отчёт не загрузился — экран показывает ошибку с повтором, а не «всё разобрано». */
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ResolutionTab>('active');
  const [deferred, setDeferred] = useState<Set<string>>(() => new Set());
  const [toTaste, setToTaste] = useState<Set<string>>(() => new Set());
  const [createFor, setCreateFor] = useState<ResolutionItem | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      // k1614: отчёт обязателен, справочник и категории — нет: без них «Разбор»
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
    } catch (err: unknown) {
      const message = err instanceof Error && err.message ? err.message : 'Не удалось загрузить разбор';
      setError(message);
      showError(message);
    } finally { setLoading(false); }
  }, [showError]);

  useEffect(() => { setDeferred(readDeferred()); setToTaste(readKeySet(TASTE_KEY)); }, []);
  useEffect(() => { void load(); }, [load]);

  const persistTaste = useCallback((next: Set<string>) => { setToTaste(next); writeKeySet(TASTE_KEY, next); }, []);
  const persistDeferred = useCallback((next: Set<string>) => { setDeferred(next); writeDeferred(next); }, []);

  const view = useMemo<ResolutionReport | null>(() => {
    if (!report) return null;
    const items = report.items.map((item) => {
      const tasted = toTaste.has(item.nameNorm);
      if (deferred.has(item.nameNorm)) return { ...item, status: 'DEFERRED' as const, toTaste: tasted };
      return { ...item, toTaste: tasted };
    });
    const resolved = items.filter((i) => i.status === 'RESOLVED').length;
    const suggested = items.filter((i) => i.status === 'SUGGESTED').length;
    const unresolved = items.filter((i) => i.status === 'UNRESOLVED').length;
    const deferredCount = items.filter((i) => i.status === 'DEFERRED').length;
    const denom = items.length - deferredCount;
    return {
      summary: {
        total: denom, resolved, suggested, unresolved, deferred: deferredCount,
        percentResolved: denom === 0 ? 100 : Math.round((resolved * 100) / denom),
      },
      items,
    };
  }, [report, deferred, toTaste]);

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
    } finally { setBusy(false); }
  };

  /**
   * Связать название с продуктом. `productName` — для тоста макета «X → Y»
   * (m-resolution.html:73); без него — прежний текст веба.
   */
  const handlePick = async (item: ResolutionItem, ingredientId: string | number, productName?: string) => {
    setBusy(true);
    try {
      await applyResolution(item.displayName, item.nameNorm, ingredientId);
      setReport(await getResolutionReport());
      if (deferred.has(item.nameNorm)) { const next = new Set(deferred); next.delete(item.nameNorm); persistDeferred(next); }
      if (toTaste.has(item.nameNorm)) { const next = new Set(toTaste); next.delete(item.nameNorm); persistTaste(next); }
      showSuccess(productName
        ? `${item.displayName} → ${productName}`
        : `«${item.displayName}» связано — граммы попадут в расчёт покупки`);
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Не удалось применить');
    } finally { setBusy(false); }
  };

  const handleToggleTaste = (item: ResolutionItem) => {
    const next = new Set(toTaste);
    if (next.has(item.nameNorm)) { next.delete(item.nameNorm); showInfo(`«${item.displayName}» вернулось в работу: количество снова нужно`); }
    else { next.add(item.nameNorm); showInfo(`«${item.displayName}» — по вкусу: продукт в покупке, граммов нет`); }
    persistTaste(next);
  };

  const handleToggleDefer = (item: ResolutionItem) => {
    const next = new Set(deferred);
    if (next.has(item.nameNorm)) { next.delete(item.nameNorm); showSuccess(`«${item.displayName}» вернулось из отложенных`); }
    else { next.add(item.nameNorm); showInfo(`«${item.displayName}» отложено`); }
    persistDeferred(next);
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
    runAgain, handlePick, handleToggleTaste, handleToggleDefer, handleCreated,
    /** Повтор загрузки для состояния ошибки. */
    reload: load,
    deferredCount: counts.deferred,
  };
}

export { DEFERRED_KEY };
