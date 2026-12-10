import type { HeroModel } from '../../sync/syncQueueModel';

import SyncIcon from './SyncIcon';

/** Статус-блок `m-sync.html` → `.sync-hero` (sync.js: renderHero). */
export default function SyncHero({ hero, onAct }: { hero: HeroModel; onAct: (act: 'sync' | 'check') => void }) {
  const action = hero.action;
  return (
    <div className="sync-hero" data-tone={hero.tone} data-testid="sync-hero">
      <span className="sync-hero-ic"><SyncIcon name={hero.icon} /></span>
      <h2 className="sync-hero-title">{hero.title}</h2>
      <p className="sync-hero-sub">{hero.sub}</p>
      {hero.count && <div className="sync-hero-count">{hero.count}</div>}
      {(action || hero.hint) && (
        <div className="sync-hero-act">
          {action && (action.kind === 'text'
            ? (
              <button type="button" className="sync-textbtn" onClick={() => onAct(action.act)} data-act={action.act}>
                {action.label}
              </button>
            )
            : (
              <button type="button" className="sync-main-btn" onClick={() => onAct(action.act)} data-act={action.act}>
                {action.label}
              </button>
            ))}
          {hero.hint && <span className="sync-hint">{hero.hint}</span>}
        </div>
      )}
    </div>
  );
}
