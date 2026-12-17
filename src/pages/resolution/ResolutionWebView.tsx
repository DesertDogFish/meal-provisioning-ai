import { useState } from 'react';

import type { ResolutionItem } from '../../types/resolution';
import ProductFormModal from '../../components/ProductFormModal';
import { ScreenStateView } from '../../components/ScreenStateViews';
import { useOffline } from '../../hooks/useOffline';
import { groupByDish, dishesLabel } from '../../utils/resolutionView';
import { namesWord } from '../../utils/text';

import ResolutionTabs from './ResolutionTabs';
import ResolutionListPanel from './ResolutionListPanel';
import ResolutionEmpty from './ResolutionEmpty';
import ResolutionLinkDialog from './ResolutionLinkDialog';
import type { useResolutionPage } from './useResolutionPage';

type Vm = ReturnType<typeof useResolutionPage>;

/** Подпись списка под вкладками (k2928: два экрана — матчинг и история). */
const SECTION_LABEL: Record<string, string> = {
  match: 'Требуют решения',
  history: 'Решённые',
};

/**
 * k1193: разметка «Разбора» по resolution-web.html.
 *
 * k2457: список рисует пачку блюд (ResolutionListPanel), состояние экрана идёт
 * через общий ScreenStateView: загрузка (в ResolutionPage), ошибка с повтором,
 * пусто и готовый список. Раньше ошибка веба терялась и экран показывал
 * «Всё разобрано» даже когда отчёт не загрузился.
 */
export default function ResolutionWebView({ vm }: { vm: Vm }) {
  const [linkFor, setLinkFor] = useState<ResolutionItem | null>(null);
  const { online } = useOffline();
  // Очередь матчинга = ждут решения + предложения автомата (их подтверждают).
  const wait = vm.counts.waiting + vm.counts.auto;
  const sub = wait > 0 ? `${wait} ${namesWord(wait)} ждут решения` : 'Всё разобрано';
  const countLabel = vm.tab === 'match'
    ? dishesLabel(groupByDish(vm.items).length)
    : `${vm.items.length} ${namesWord(vm.items.length)}`;

  return (
    <div className="resolution-page" data-testid="resolution-page">
      <div className="page-head" data-testid="resolution-page-head">
        <div>
          <h1>Разбор</h1>
          <div className="head-sub">{sub}</div>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-ghost btn-sm"
            onClick={() => void vm.runAgain()} disabled={vm.busy} data-testid="resolution-run">
            {vm.busy ? 'Идёт разбор…' : 'Проверить снова'}
          </button>
        </div>
      </div>

      <ResolutionTabs tab={vm.tab} counts={vm.counts} onTab={(t) => vm.setTab(t)} />

      <div className="section-label">
        {SECTION_LABEL[vm.tab] ?? SECTION_LABEL.match}
        {vm.items.length > 0 ? ` · ${countLabel}` : ''}
      </div>

      <ScreenStateView
        offline={!online}
        error={Boolean(vm.error)}
        errorText={vm.error ?? undefined}
        onRetry={vm.reload}
        empty={vm.items.length === 0}
        emptyNode={<ResolutionEmpty screen={vm.tab} counts={vm.counts} onOpenHistory={() => vm.setTab('history')} />}
        skeletonRows={4}
      >
        <ResolutionListPanel
          items={vm.items}
          mode={vm.tab === 'history' ? 'done' : 'wait'}
          onPick={(it, id) => void vm.handlePick(it, id)}
          onCreate={vm.setCreateFor}
          onConfirm={vm.handleConfirm}
          onReject={vm.handleReject}
          onUndoReject={(it) => void vm.handleUndoReject(it)}
          onOpenLink={setLinkFor}
        />
      </ScreenStateView>

      {linkFor ? (
        <ResolutionLinkDialog
          item={linkFor}
          products={vm.products}
          busy={vm.busy}
          onPick={(it, id) => { setLinkFor(null); void vm.handlePick(it, id); }}
          onCreate={(it) => { setLinkFor(null); vm.setCreateFor(it); }}
          onClose={() => setLinkFor(null)}
        />
      ) : null}

      {vm.createFor ? (
        <ProductFormModal open initialProduct={{ name: vm.createFor.displayName }}
          categories={vm.categories}
          onClose={() => vm.setCreateFor(null)} onSaved={() => { void vm.handleCreated(vm.createFor!); }} />
      ) : null}
    </div>
  );
}
