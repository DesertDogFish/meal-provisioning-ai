import type { ResolutionItem } from '../../types/resolution';

export interface ResolutionListPanelProps {
  items: ResolutionItem[];
  onPick: (item: ResolutionItem, productId: string | number) => void;
  onCreate: (item: ResolutionItem) => void;
}

/** k1193: строки незнакомых названий — panel + rowitem, действия 32px. */
export default function ResolutionListPanel({ items, onPick, onCreate }: ResolutionListPanelProps) {
  return (
    <div className="panel" data-testid="resolution-list">
      {items.map((item) => {
        const done = item.status === 'RESOLVED';
        const candidate = item.similar?.[0];
        const recipe = item.occurrences?.[0]?.recipeName;
        return (
          <div className="rowitem" key={item.nameNorm}>
            <div>
              {item.displayName}
              <small>
                {recipe ? `из рецепта «${recipe}»` : 'незнакомое название'}
                {candidate && candidate.id != null ? ` · похоже на «${candidate.name}»` : ''}
              </small>
            </div>
            {done ? (
              <span className="res-result">связано</span>
            ) : (
              <span className="res-acts">
                <button type="button" className="btn btn-soft btn-sm" onClick={() => onCreate(item)}>Создать продукт</button>
                <button type="button" className="btn btn-primary btn-sm"
                  disabled={candidate?.id == null}
                  onClick={() => { if (candidate?.id != null) onPick(item, candidate.id); }}>
                  Связать
                </button>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
