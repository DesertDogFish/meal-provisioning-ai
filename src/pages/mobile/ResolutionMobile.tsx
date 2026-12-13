import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import ProductFormModal from '../../components/ProductFormModal';
import { ScreenStateView } from '../../components/ScreenStateViews';
import type { ResolutionItem } from '../../types/resolution';
import type { useResolutionPage } from '../resolution/useResolutionPage';
import ResolutionListPanel from '../resolution/ResolutionListPanel';

import ResolutionLinkSheet from './resolution/ResolutionLinkSheet';
import { EMPTY_TEXT, doneItems, tabLabels, waitItems, type ResTab } from './resolution/resolutionRows';

import '../../styles/resolution-mobile.css';

type Vm = ReturnType<typeof useResolutionPage>;

/**
 * k1614: мобильный «Разбор названий» — 1:1 `provisions/design-lab/m-resolution.html`
 * (`.topbar` → `.seg#tabs` → `.view#panel` → карточка блюда со строками).
 *
 * k2457: карточки сгруппированы по блюдам общим списком (ResolutionListPanel):
 * у продукта одна главная кнопка, второстепенные действия — в меню ⋮.
 *
 * Таб — из адреса (`?tab=done`), поэтому состояние переживает reload и подэкран
 * «Решённые» можно проверить гейтом (`resolution-m-done`, клик по табу макета).
 * Лист «Связать название» (`#ov-link` макета, шаг 2) — `ResolutionLinkSheet`.
 *
 * Состояния: загрузка — брендовый `.page-loader` (в `ResolutionPage`), ошибка —
 * отдельный блок с «Повторить» (в макете ошибки нет: иначе было «всё разобрано»
 * и «· 0», то есть ложь про данные).
 */
export default function ResolutionMobile({ vm }: { vm: Vm }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [linkFor, setLinkFor] = useState<ResolutionItem | null>(null);
  const tab: ResTab = params.get('tab') === 'done' ? 'done' : 'wait';
  const labels = tabLabels(vm.counts);
  const items = tab === 'done'
    ? doneItems(vm.allItems, vm.recentlyLinked)
    : waitItems(vm.allItems);

  const setTab = (next: ResTab) => {
    setParams(next === 'wait' ? {} : { tab: next }, { replace: true });
  };

  // Как в макете: «Выбрать» и «Создать продукт» сразу закрывают лист.
  const handlePick = (item: ResolutionItem, ingredientId: string | number, productName: string) => {
    setLinkFor(null);
    void vm.handlePick(item, ingredientId, productName);
  };
  const handleCreateFromSheet = (item: ResolutionItem) => {
    setLinkFor(null);
    vm.setCreateFor(item);
  };
  /** Строка списка знает только id продукта: имя нужно для тоста «X → Y». */
  const pickFromList = (item: ResolutionItem, ingredientId: string | number) => {
    const product = vm.products.find((p) => String(p.id) === String(ingredientId));
    handlePick(item, ingredientId, product?.name ?? '');
  };

  return (
    <div className="res-m" data-testid="resolution-page">
      <div className="topbar">
        <button type="button" className="icon-btn" aria-label="Назад" onClick={() => navigate('/more')}>
          {/* SVG дословно из m-resolution.html:14 */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <h1>Разбор</h1>
        <button
          type="button"
          className="icon-btn"
          aria-label="Проверить снова"
          onClick={() => void vm.runAgain('Проверяем названия заново…')}
        >
          {/* SVG дословно из m-resolution.html:14 (#refresh) */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M21 12a9 9 0 1 1-3-6.7" />
            <path d="M21 3v6h-6" />
          </svg>
        </button>
      </div>

      {vm.error ? (
        <div className="view" id="panel">
          <div className="empty empty--error" data-testid="resolution-error">
            <span>Не удалось загрузить разбор</span>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => void vm.reload()}>
              Повторить
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* В макете сегмент лежит в блоке с padding 12 (m-resolution.html:15). */}
          <div className="res-tabs-wrap">
            <div className="seg" id="tabs" role="tablist" aria-label="Списки названий">
              <button
                type="button"
                role="tab"
                data-r="wait"
                aria-selected={tab === 'wait'}
                onClick={() => setTab('wait')}
              >
                {labels.wait}
              </button>
              <button
                type="button"
                role="tab"
                data-r="done"
                aria-selected={tab === 'done'}
                onClick={() => setTab('done')}
              >
                {labels.done}
              </button>
            </div>
          </div>

          <div className="view" id="panel">
            <ScreenStateView
              empty={items.length === 0}
              emptyNode={(
                <div className="empty" data-testid="resolution-empty">
                  {EMPTY_TEXT[tab]}
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => void vm.runAgain('Проверяем названия заново…')}>
                    Проверить снова
                  </button>
                </div>
              )}
            >
              <ResolutionListPanel
                items={items}
                mode={tab === 'done' ? 'done' : 'wait'}
                onPick={pickFromList}
                onCreate={vm.setCreateFor}
                onConfirm={vm.handleConfirm}
                onReject={vm.handleReject}
                onUndoReject={(it) => void vm.handleUndoReject(it)}
                onToggleDefer={vm.handleToggleDefer}
                isDeferred={(n) => vm.decisionSets.DEFERRED.has(n)}
                onOpenLink={setLinkFor}
              />
            </ScreenStateView>
          </div>
        </>
      )}

      {linkFor ? (
        <ResolutionLinkSheet
          item={linkFor}
          products={vm.products}
          busy={vm.busy}
          onPick={handlePick}
          onCreate={handleCreateFromSheet}
          onClose={() => setLinkFor(null)}
        />
      ) : null}

      {vm.createFor ? (
        <ProductFormModal
          open
          categories={vm.categories}
          initialProduct={{ name: vm.createFor.displayName }}
          onClose={() => vm.setCreateFor(null)}
          onSaved={() => { void vm.handleCreated(vm.createFor!); }}
        />
      ) : null}
    </div>
  );
}
