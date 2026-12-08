import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ListChecks, Sparkles } from 'lucide-react';

import {
  applyResolution,
  getResolutionReport,
  readDeferred,
  runResolution,
  writeDeferred,
} from '../api/resolution';
import { api } from '../api/client';
import { Button } from '../components/Button';
import PageHero from '../components/PageHero';
import { useIsMobile } from '../components/FilterSheet';
import PageLoader from '../components/PageLoader';
import ProductFormModal from '../components/ProductFormModal';
import { ResolutionCard } from '../components/ResolutionCard';
import { useToast } from '../components/ToastProvider';
import type { ResolutionItem, ResolutionReport } from '../types/resolution';
import { countResolution, itemsForTab, type ResolutionTab } from '../utils/resolutionView';

/**
 * Экран «Разобрать» (/resolution).
 *
 * Задача, которую решает экран: в рецепты пришли названия ингредиентов, которых
 * нет в справочнике («крупа гречн.», «масло раст. рафин. дезодор.»). Пока
 * название не сведено к продукту, его граммы не попадают в расчёт покупки —
 * поход уходит без части еды. Здесь человек закрывает эти названия пачкой,
 * не заходя в каждое блюдо.
 *
 * Решения владельца, реализованные здесь:
 *  1. Одна карточка = одно нормализованное название (группирует сервер).
 *  2. Точное совпадение сервер применяет САМ — такие строки не показываются
 *     как задача, они видны во вкладке «Все» с подписью «связано автоматически».
 *  3. Похожие — только по кнопке «Связать с …» (в карточке).
 *  4. «По вкусу» — отдельный статус и отдельная вкладка: продукт нужен, граммов
 *     нет. «Отложить» — отдельная вкладка «Отложенные» с кнопкой «Вернуть».
 *  5. Пустой экран рассказывает, что это за место и сколько уже сделано.
 */
interface SimpleProduct {
  id: string | number;
  name: string;
  unit: string;
}

/** Вкладки: порядок отражает рабочий поток, а не алфавит. */
const TABS: Array<{ id: ResolutionTab; label: string; hint: string }> = [
  { id: 'active', label: 'Требуют решения', hint: 'Названия, которые ещё не сведены к продукту — их граммы не входят в покупку.' },
  { id: 'taste', label: 'По вкусу', hint: 'Продукт нужен, но количество неизвестно: в покупке он есть, граммов нет.' },
  { id: 'deferred', label: 'Отложенные', hint: 'Скрыты до ручного возврата — вернёмся, когда будет время.' },
  { id: 'all', label: 'Все', hint: 'Всё, что нашёл разбор, включая связанное автоматически.' },
];

const TASTE_KEY = 'provision.resolution.taste';

export default function ResolutionPage() {
  const { showError, showSuccess, showInfo } = useToast();
  const isMobile = useIsMobile();
  const [report, setReport] = useState<ResolutionReport | null>(null);
  const [products, setProducts] = useState<SimpleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<ResolutionTab>('active');
  /** Отложенные хранятся на устройстве (см. api/resolution.ts). */
  const [deferred, setDeferred] = useState<Set<string>>(() => new Set());
  /** «По вкусу» — тоже локальная пометка, ключ тот же — nameNorm. */
  const [toTaste, setToTaste] = useState<Set<string>>(() => new Set());
  const [createFor, setCreateFor] = useState<ResolutionItem | null>(null);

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

  // Пометки восстанавливаем из localStorage ДО загрузки отчёта, иначе карточки
  // мигнут «активными» и человек нажмёт лишнюю кнопку.
  useEffect(() => {
    setDeferred(readDeferred());
    setToTaste(readKeySet(TASTE_KEY));
  }, []);

  useEffect(() => { void load(); }, [load]);

  const persistTaste = useCallback((next: Set<string>) => {
    setToTaste(next);
    writeKeySet(TASTE_KEY, next);
  }, []);

  const persistDeferred = useCallback((next: Set<string>) => {
    setDeferred(next);
    writeDeferred(next);
  }, []);

  /** Наложение локальных пометок на серверный отчёт — единый вид для всех вкладок. */
  const view = useMemo<ResolutionReport | null>(() => {
    if (!report) return null;
    const items = report.items.map((item) => {
      const tasted = toTaste.has(item.nameNorm);
      if (deferred.has(item.nameNorm)) {
        return { ...item, status: 'DEFERRED' as const, toTaste: tasted };
      }
      return { ...item, toTaste: tasted };
    });
    const resolved = items.filter((i) => i.status === 'RESOLVED').length;
    const suggested = items.filter((i) => i.status === 'SUGGESTED').length;
    const unresolved = items.filter((i) => i.status === 'UNRESOLVED').length;
    const deferredCount = items.filter((i) => i.status === 'DEFERRED').length;
    // «решено» = связано (авто + руками); отложенное в знаменатель не входит:
    // проценты должны расти от работы человека, а не падать от «отложить».
    const denom = items.length - deferredCount;
    return {
      summary: {
        total: denom,
        resolved,
        suggested,
        unresolved,
        deferred: deferredCount,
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
    } finally {
      setBusy(false);
    }
  };

  const handlePick = async (item: ResolutionItem, ingredientId: string | number) => {
    setBusy(true);
    try {
      await applyResolution(item.displayName, item.nameNorm, ingredientId);
      const r = await getResolutionReport();
      setReport(r);
      // связанное название больше не «отложено» и не «по вкусу»
      if (deferred.has(item.nameNorm)) {
        const next = new Set(deferred);
        next.delete(item.nameNorm);
        persistDeferred(next);
      }
      if (toTaste.has(item.nameNorm)) {
        const next = new Set(toTaste);
        next.delete(item.nameNorm);
        persistTaste(next);
      }
      showSuccess(`«${item.displayName}» связано — граммы попадут в расчёт покупки`);
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Не удалось применить');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTaste = (item: ResolutionItem) => {
    const next = new Set(toTaste);
    if (next.has(item.nameNorm)) {
      next.delete(item.nameNorm);
      showInfo(`«${item.displayName}» вернулось в работу: количество снова нужно`);
    } else {
      next.add(item.nameNorm);
      showInfo(`«${item.displayName}» — по вкусу: продукт в покупке, граммов нет`);
    }
    persistTaste(next);
  };

  const handleToggleDefer = (item: ResolutionItem) => {
    const next = new Set(deferred);
    if (next.has(item.nameNorm)) {
      next.delete(item.nameNorm);
      showSuccess(`«${item.displayName}» вернулось из отложенных`);
    } else {
      next.add(item.nameNorm);
      showInfo(`«${item.displayName}» отложено — вернуть можно во вкладке «Отложенные»`);
    }
    persistDeferred(next);
  };

  /** Создание продукта: сохранили — сразу связываем название с ним. */
  const handleCreated = async (it: ResolutionItem) => {
    setCreateFor(null);
    try {
      const r = await getResolutionReport();
      setReport(r);
      const fresh = await api.get<{ content?: SimpleProduct[] } | SimpleProduct[]>(
        '/admin/products',
        { params: { size: '1000' } },
      );
      const list = Array.isArray(fresh) ? fresh : (fresh.content ?? []);
      const created = list.find((p) => p.name === it.displayName);
      if (created) await handlePick(it, created.id);
      else showInfo('Продукт создан — свяжите его кнопкой «Выбрать продукт»');
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Продукт создан, но связать не удалось');
    }
  };

  if (loading) return <PageLoader />;

  const s = view?.summary;
  const nothingAtAll = (view?.items.length ?? 0) === 0;
  const activeTab = TABS.find((t) => t.id === tab) ?? TABS[0];
  const tabCount = (id: ResolutionTab): number => {
    switch (id) {
      case 'active': return counts.active;
      case 'taste': return counts.toTaste;
      case 'deferred': return counts.deferred;
      case 'all': return view?.items.length ?? 0;
      default: return 0;
    }
  };

  return (
    <div className="resolution-page" data-testid="resolution-page">
      {isMobile ? (
        <PageHero
          title="Разобрать"
          subtitle={
            counts.active > 0
              ? `${counts.active} ${plural(counts.active, 'название ждёт', 'названия ждут', 'названий ждут')} решения`
              : 'Незнакомые названия ингредиентов из рецептов'
          }
          right={
            <Button variant="soft" onClick={runAgain} disabled={busy} data-testid="resolution-run" className="min-h-[44px]">
              {busy ? 'Идёт разбор…' : 'Проверить снова'}
            </Button>
          }
        />
      ) : (
        <div className="page-head" data-testid="resolution-page-head">
          <div>
            <h1>Разбор</h1>
            <div className="head-sub">
              {counts.active > 0
                ? `${counts.active} ${plural(counts.active, 'название ждёт', 'названия ждут', 'названий ждут')} решения`
                : 'Всё разобрано — незнакомых названий нет'}
            </div>
          </div>
          <div className="head-actions flex">
            <Button variant="ghost" onClick={runAgain} disabled={busy} data-testid="resolution-run" className="min-h-[44px]">
              {busy ? 'Идёт разбор…' : 'Проверить снова'}
            </Button>
          </div>
        </div>
      )}

      <div className="resolution-body">
        {s ? (
          <section className="resolution-summary" data-testid="resolution-summary">
            <div className="resolution-summary__figure">
              <span className="resolution-summary__percent" data-testid="resolution-percent">
                {s.percentResolved}%
              </span>
              <span className="resolution-summary__caption">
                решено — {s.resolved} из {s.total}
              </span>
            </div>
            <dl className="resolution-summary__grid">
              <div>
                <dt>Ждут решения</dt>
                <dd data-testid="resolution-count-active">{counts.active}</dd>
              </div>
              <div>
                <dt>По вкусу</dt>
                <dd data-testid="resolution-count-taste">{counts.toTaste}</dd>
              </div>
              <div>
                <dt>Отложено</dt>
                <dd data-testid="resolution-count-deferred">{counts.deferred}</dd>
              </div>
              <div>
                <dt>Связано</dt>
                <dd data-testid="resolution-count-linked">{counts.resolved}</dd>
              </div>
            </dl>
          </section>
        ) : null}

        <div className="resolution-tabs" role="tablist" aria-label="Списки названий">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`resolution-tab${tab === t.id ? ' is-active' : ''}`}
              onClick={() => setTab(t.id)}
              data-testid={`resolution-filter-${t.id}`}
            >
              <span className="resolution-tab__label">{t.label}</span>
              <span className="resolution-tab__count">{tabCount(t.id)}</span>
            </button>
          ))}
        </div>
        <p className="resolution-tabs__hint" data-testid="resolution-tab-hint">{activeTab.hint}</p>

        {nothingAtAll ? (
          <section className="resolution-empty" data-testid="resolution-empty">
            <CheckCircle2 size={40} aria-hidden className="resolution-empty__icon" />
            <h2 className="resolution-empty__title">Разбирать нечего</h2>
            <p className="resolution-empty__text">
              Все названия ингредиентов из рецептов уже сведены к продуктам справочника —
              их граммы считаются в плане и в закупке.
            </p>
            <p className="resolution-empty__text">
              Сюда попадают новые названия: после импорта каталога или правки рецепта.
              Разбор запускается автоматически при открытии экрана.
            </p>
            <Button
              variant="primary"
              onClick={runAgain}
              disabled={busy}
              className="min-h-[44px]"
              data-testid="resolution-empty-rerun"
            >
              <ListChecks size={16} aria-hidden /> Проверить снова
            </Button>
          </section>
        ) : items.length === 0 ? (
          <section className="resolution-tab-empty" data-testid="resolution-tab-empty">
            {tab === 'active' ? (
              <>
                <Sparkles size={28} aria-hidden />
                <p className="resolution-tab-empty__title">Всё разобрано</p>
                <p>
                  Ни одно название не ждёт решения. Связано: {counts.resolved}
                  {counts.toTaste > 0 ? `, по вкусу: ${counts.toTaste}` : ''}
                  {counts.deferred > 0 ? `, отложено: ${counts.deferred}` : ''}.
                </p>
                {counts.deferred > 0 ? (
                  <Button
                    variant="soft"
                    onClick={() => setTab('deferred')}
                    className="min-h-[44px]"
                    data-testid="resolution-go-deferred"
                  >
                    Открыть отложенные ({counts.deferred})
                  </Button>
                ) : null}
              </>
            ) : (
              <p>
                {tab === 'taste'
                  ? 'Здесь пока пусто — ни одно название не помечено «по вкусу».'
                  : tab === 'deferred'
                    ? 'Отложенных нет: всё, что нашёл разбор, ждёт решения.'
                    : 'Список пуст.'}
              </p>
            )}
          </section>
        ) : (
          <div className="resolution-list" data-testid="resolution-list">
            {items.map((item) => (
              <ResolutionCard
                key={item.nameNorm}
                item={item}
                products={products}
                onPick={handlePick}
                onToggleTaste={handleToggleTaste}
                onToggleDefer={handleToggleDefer}
                onCreate={(it) => setCreateFor(it)}
                busy={busy}
              />
            ))}
          </div>
        )}
      </div>

      {/* Создание продукта с предзаполненным названием: каталог пополняется ровно
          тем словом, что пришло из рецепта; связь ставим после сохранения. */}
      {createFor ? (
        <ProductFormModal
          open
          initialProduct={{ name: createFor.displayName }}
          onClose={() => setCreateFor(null)}
          onSaved={() => { void handleCreated(createFor); }}
        />
      ) : null}
    </div>
  );
}

/** Прочитать локальный набор пометок; битые данные не ломают экран. */
function readKeySet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((x): x is string => typeof x === 'string' && x.length > 0));
  } catch {
    return new Set();
  }
}

/** Сохранить набор пометок; пустой набор удаляет ключ, а не пишет «[]». */
function writeKeySet(key: string, values: Set<string>): void {
  try {
    if (values.size === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify([...values]));
  } catch {
    // приватный режим/квота: пометка проживёт только эту вкладку
  }
}

/** Форма слова по числу: «1 название ждёт / 2 названия ждут / 5 названий ждут». */
function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = Math.abs(n) % 10;
  const mod100 = Math.abs(n) % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
}
