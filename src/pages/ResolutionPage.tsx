import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  applyResolution,
  getResolutionReport,
  runResolution,
  type ResolutionItem,
  type ResolutionReport,
} from '../api/resolution';
import { api } from '../api/client';
import { Button } from '../components/Button';
import PageHero from '../components/PageHero';
import PageLoader from '../components/PageLoader';
import { ResolutionCard } from '../components/ResolutionCard';
import { useToast } from '../components/ToastProvider';

/**
 * Задача recipe-ingredient-resolution (tasks/recipe-ingredient-resolution.md), подзадача 5.
 *
 * Единый экран «Разобрать» — главное требование владельца: не лазить по каждому
 * рецепту, а увидеть все нерешённые названия сразу и закрыть их одним действием.
 *
 * Группировка: карточка = нормализованное название, а не строка рецепта. Одно
 * «молоко» из 20 рецептов — одно действие. Количество использований показано,
 * чтобы было видно, сколько работы закрывает выбор.
 *
 * Метрика «решено N из M» вынесена наверх: у владельца должна быть понятная цель.
 */
interface SimpleProduct {
  id: string | number;
  name: string;
  unit: string;
}

export default function ResolutionPage() {
  const { showError, showSuccess } = useToast();
  const [report, setReport] = useState<ResolutionReport | null>(null);
  const [products, setProducts] = useState<SimpleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const [r, p] = await Promise.all([
        getResolutionReport(),
        api.get<{ content?: SimpleProduct[] } | SimpleProduct[]>('/admin/products', {
          params: { size: '1000' },
        }),
      ]);
      setReport(r);
      const list = Array.isArray(p) ? p : (p.content ?? []);
      setProducts(list.map((x) => ({ id: x.id, name: x.name, unit: x.unit })));
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Не удалось загрузить разбор');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => { void load(); }, [load]);

  const runAgain = async () => {
    setBusy(true);
    try {
      const r = await runResolution(true);
      setReport(r);
      showSuccess(`Разбор выполнен: решено ${r.summary.resolved} из ${r.summary.total}`);
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Разбор не удался');
    } finally {
      setBusy(false);
    }
  };

  const handlePick = async (item: ResolutionItem, ingredientId: string | number) => {
    setBusy(true);
    try {
      await applyResolution(item.displayName, item.nameNorm, ingredientId);
      // строка должна уйти из списка нерешённых — перечитываем отчёт
      const r = await getResolutionReport();
      setReport(r);
      showSuccess(`«${item.displayName}» сопоставлено`);
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Не удалось применить');
    } finally {
      setBusy(false);
    }
  };

  const handleIgnore = async (item: ResolutionItem) => {
    // «По вкусу» — решение человека: продукт для этой строки заводить не нужно.
    // Убираем карточку из рабочего списка до следующего прогона и пересчитываем
    // сводку локально, чтобы метрика «решено N из M» не врала.
    setReport((prev) => {
      if (!prev) return prev;
      const remaining = prev.items.filter((i) => i.nameNorm !== item.nameNorm);
      const resolved = remaining.filter((i) => i.status === 'RESOLVED').length;
      return {
        summary: {
          ...prev.summary,
          total: remaining.length,
          resolved,
          unresolved: remaining.filter((i) => i.status === 'UNRESOLVED').length,
          suggested: remaining.filter((i) => i.status === 'SUGGESTED').length,
          percentResolved: remaining.length === 0
            ? 100
            : Math.round((resolved * 100) / remaining.length),
        },
        items: remaining,
      };
    });
    showSuccess(`«${item.displayName}» отмечено «по вкусу»`);
  };

  const items = useMemo(() => {
    if (!report) return [];
    return filter === 'all' ? report.items : report.items.filter((i) => i.status !== 'RESOLVED');
  }, [report, filter]);

  if (loading) return <PageLoader />;

  const s = report?.summary;

  return (
    <div data-testid="resolution-page">
      <PageHero
        title="Разобрать"
        subtitle="Незнакомые названия ингредиентов: выберите продукт или создайте новый"
        right={
          <Button variant="soft" onClick={runAgain} disabled={busy} data-testid="resolution-run">
            {busy ? 'Идёт разбор…' : 'Разобрать заново'}
          </Button>
        }
      />

      <div className="px-4 md:px-6 py-4 space-y-4 max-w-4xl mx-auto">
        {s ? (
          <div
            className="rounded-xl p-4"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
            data-testid="resolution-summary"
          >
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold" style={{ color: 'var(--text)' }} data-testid="resolution-percent">
                {s.percentResolved}%
              </span>
              <span className="text-sm" style={{ color: 'var(--muted)' }}>
                решено — {s.resolved} из {s.total}
              </span>
            </div>
            <div className="text-sm mt-1" style={{ color: 'var(--text-2)' }}>
              требуют решения: {s.unresolved + s.suggested}
              {s.suggested > 0 ? ` (${s.suggested} с подсказкой)` : ''}
            </div>
          </div>
        ) : null}

        <div className="flex gap-2" role="tablist">
          <Button
            variant={filter === 'pending' ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setFilter('pending')}
            data-testid="resolution-filter-pending"
          >
            Требуют решения
          </Button>
          <Button
            variant={filter === 'all' ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setFilter('all')}
            data-testid="resolution-filter-all"
          >
            Все ({report?.summary.total ?? 0})
          </Button>
        </div>

        {items.length === 0 ? (
          <p className="py-8 text-center" style={{ color: 'var(--muted)' }} data-testid="resolution-empty">
            Всё разобрано — нерешённых названий нет.
          </p>
        ) : (
          <div className="space-y-3" data-testid="resolution-list">
            {items.map((item) => (
              <ResolutionCard
                key={item.nameNorm}
                item={item}
                products={products}
                onPick={handlePick}
                onIgnore={handleIgnore}
                busy={busy}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
