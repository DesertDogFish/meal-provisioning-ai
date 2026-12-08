import { useCallback, useEffect, useMemo, useState } from 'react';

import { api } from '../../api/client';
import {
  applyResolution, getResolutionReport, readDeferred, runResolution, writeDeferred,
} from '../../api/resolution';
import { useToast } from '../../components/ToastProvider';
import type { ResolutionItem, ResolutionReport } from '../../types/resolution';
import { countResolution, itemsForTab, type ResolutionTab } from '../../utils/resolutionView';

const TASTE_KEY = 'pv-resolution-taste';
const DEFERRED_KEY = 'pv-resolution-deferred';
interface SimpleProduct { id: string | number; name: string; unit: string }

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
  const [products, setProducts] = useState<SimpleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<ResolutionTab>('active');
  const [deferred, setDeferred] = useState<Set<string>>(() => new Set());
  const [toTaste, setToTaste] = useState<Set<string>>(() => new Set());
  const [createFor, setCreateFor] = useState<ResolutionItem | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [r, p] = await Promise.all([
        getResolutionReport(),
        api.get<{ content?: SimpleProduct[] } | SimpleProduct[]>('/admin/products', { params: { size: '1000' } }),
      ]);
      setReport(r);
      const list = Array.isArray(p) ? p : (p.content ?? []);
      setProducts(list.map((x) => ({ id: x.id, name: x.name, unit: x.unit })));
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Не удалось загрузить разбор');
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

  const runAgain = async () => {
    setBusy(true);
    try {
      const r = await runResolution(true);
      setReport(r);
      showSuccess(`Разбор выполнен: решено ${r.summary.resolved} из ${r.summary.total}`);
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Разбор не удался');
    } finally { setBusy(false); }
  };

  const handlePick = async (item: ResolutionItem, ingredientId: string | number) => {
    setBusy(true);
    try {
      await applyResolution(item.displayName, item.nameNorm, ingredientId);
      setReport(await getResolutionReport());
      if (deferred.has(item.nameNorm)) { const next = new Set(deferred); next.delete(item.nameNorm); persistDeferred(next); }
      if (toTaste.has(item.nameNorm)) { const next = new Set(toTaste); next.delete(item.nameNorm); persistTaste(next); }
      showSuccess(`«${item.displayName}» связано — граммы попадут в расчёт покупки`);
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

  const handleCreated = async (it: ResolutionItem) => {
    setCreateFor(null);
    try {
      setReport(await getResolutionReport());
      const fresh = await api.get<{ content?: SimpleProduct[] } | SimpleProduct[]>('/admin/products', { params: { size: '1000' } });
      const list = Array.isArray(fresh) ? fresh : (fresh.content ?? []);
      const created = list.find((p) => p.name === it.displayName);
      if (created) await handlePick(it, created.id);
      else showInfo('Продукт создан — свяжите его кнопкой «Выбрать продукт»');
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Продукт создан, но связать не удалось');
    }
  };

  return {
    loading, busy, tab, setTab, counts, items, products, createFor, setCreateFor,
    runAgain, handlePick, handleToggleTaste, handleToggleDefer, handleCreated,
    deferredCount: counts.deferred,
  };
}

export { DEFERRED_KEY };
