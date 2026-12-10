import { useIsMobile } from '../../components/FilterSheet';
import PageHero from '../../components/PageHero';
import ProductFormModal from '../../components/ProductFormModal';
import { Button } from '../../components/Button';

import ResolutionTabs from './ResolutionTabs';
import ResolutionListPanel from './ResolutionListPanel';
import ResolutionEmpty from './ResolutionEmpty';
import type { useResolutionPage } from './useResolutionPage';

type Vm = ReturnType<typeof useResolutionPage>;

/** k1193: разметка «Разбора» по resolution-web.html. */
export default function ResolutionWebView({ vm }: { vm: Vm }) {
  const isMobile = useIsMobile();
  const wait = vm.counts.active;
  const sub = wait > 0 ? `${wait} названий ждут решения` : 'Всё разобрано';

  return (
    <div className="resolution-page" data-testid="resolution-page">
      {isMobile ? (
        <PageHero title="Разбор" subtitle={sub} testId="resolution-hero"
          right={<Button variant="soft" onClick={() => void vm.runAgain()} disabled={vm.busy} data-testid="resolution-run">Проверить снова</Button>} />
      ) : (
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
      )}

      <ResolutionTabs tab={vm.tab as never} counts={{ active: vm.counts.active, all: vm.counts.resolved + vm.counts.toTaste + vm.counts.deferred + vm.counts.active } as never}
        onTab={(t) => vm.setTab(t)} />

      <div className="section-label">{vm.tab === 'active' ? 'Требуют решения' : 'Решённые'}</div>

      {vm.items.length === 0
        ? <ResolutionEmpty mode={vm.tab === 'active' ? 'active' : 'all'} />
        : <ResolutionListPanel items={vm.items} onPick={(it, id) => void vm.handlePick(it, id)} onCreate={vm.setCreateFor} />}

      {vm.createFor ? (
        <ProductFormModal open initialProduct={{ name: vm.createFor.displayName }}
          categories={vm.categories}
          onClose={() => vm.setCreateFor(null)} onSaved={() => { void vm.handleCreated(vm.createFor!); }} />
      ) : null}
    </div>
  );
}
