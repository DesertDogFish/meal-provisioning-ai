import { ChevronLeft, RefreshCw } from 'lucide-react';

import { useIsMobile } from '../FilterSheet';
import type { useResolutionPage } from '../../pages/resolution/useResolutionPage';
import '../../styles/m-resolution.css';

type Vm = ReturnType<typeof useResolutionPage>;

/** k1241: мобильный «Разбор» по m-resolution.html. */
export default function ResolutionMobileView({ vm, onBack }: { vm: Vm; onBack: () => void }) {
  useIsMobile();
  const wait = vm.counts.active;
  const done = vm.counts.resolved + vm.counts.deferred + vm.counts.toTaste;
  const tab = vm.tab === 'all' ? 'all' : 'active';

  return (
    <div className="m-resolution" data-testid="m-resolution">
      <div className="m-topbar">
        <button type="button" className="ico" aria-label="Назад" onClick={onBack}><ChevronLeft size={20} /></button>
        <h1>Разбор</h1>
        <button type="button" className="ico" aria-label="Проверить снова" onClick={() => void vm.runAgain()}><RefreshCw size={18} /></button>
      </div>

      <div className="subtabs" role="tablist" aria-label="Списки названий">
        <button type="button" role="tab" aria-selected={tab === 'active'} onClick={() => vm.setTab('active')}>
          Требуют решения · {wait}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => vm.setTab('all')}>
          Решённые · {done}
        </button>
      </div>

      <div className="card-label">{tab === 'active' ? 'Требуют решения' : 'Решённые'}</div>

      {vm.items.length === 0 ? (
        <div className="empty">{tab === 'active' ? 'Новых названий нет — всё разобрано.' : 'Пока ничего не разобрано.'}</div>
      ) : (
        <div className="card m-res-list">
          {vm.items.map((item) => {
            const isDone = item.status === 'RESOLVED' || item.status === 'DEFERRED';
            const hint = item.occurrences?.[0]?.raw ?? item.occurrences?.[0]?.recipeName ?? '';
            return (
              <div className="row" key={item.nameNorm}>
                <div className="row-name">
                  {item.displayName}
                  {hint && <div className="row-meta">{hint}</div>}
                </div>
                {isDone ? (
                  <span className="res-result">разобрано</span>
                ) : (
                  <div className="row-acts">
                    <button type="button" className="btn btn-soft btn-sm" onClick={() => vm.setCreateFor(item)}>Создать продукт</button>
                    <button type="button" className="btn btn-primary btn-sm" disabled={!item.similar?.length}
                      onClick={() => { const c = item.similar?.[0]; if (c?.id != null) void vm.handlePick(item, c.id); }}>
                      Связать
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
