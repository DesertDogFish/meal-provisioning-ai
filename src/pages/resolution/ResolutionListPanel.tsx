import type { ResolutionItem } from '../../types/resolution';
import { similarCandidates } from '../../utils/resolutionView';

export interface ResolutionListPanelProps {
  items: ResolutionItem[];
  onPick: (item: ResolutionItem, productId: string | number) => void;
  onCreate: (item: ResolutionItem) => void;
  /** k1697: подтвердить высокоуверенное предложение автомата. */
  onConfirm: (item: ResolutionItem) => void;
  /** k1697: отклонить связь (не предлагать снова). */
  onReject: (item: ResolutionItem) => void;
  /** k1697: вернуть отклонённое в работу. */
  onUndoReject: (item: ResolutionItem) => void;
}

/**
 * k1193: строки незнакомых названий. k1697: у строки теперь есть действие по
 * статусу — подтвердить/отклонить предложенное автоматом, вернуть отклонённое,
 * связать с любым из похожих продуктов или создать новый.
 */
export default function ResolutionListPanel({
  items, onPick, onCreate, onConfirm, onReject, onUndoReject,
}: ResolutionListPanelProps) {
  return (
    <div className="panel" data-testid="resolution-list">
      {items.map((item) => {
        const done = item.status === 'RESOLVED';
        const rejected = item.status === 'REJECTED';
        const auto = item.status === 'AUTO_LINKED';
        const candidates = similarCandidates(item);
        const recipe = item.occurrences?.[0]?.recipeName;
        return (
          <div className="rowitem" key={item.nameNorm} data-status={item.status}>
            <div>
              {item.displayName}
              <small>
                {recipe ? `из рецепта «${recipe}»` : 'незнакомое название'}
                {auto && item.suggestedIngredientName
                  ? ` · предложено: «${item.suggestedIngredientName}» (${Math.round(item.confidence * 100)}%)`
                  : candidates[0] ? ` · похоже на «${candidates[0].name}»` : ''}
              </small>
            </div>
            {done ? (
              <span className="res-result">связано</span>
            ) : rejected ? (
              <span className="res-acts">
                <button type="button" className="btn btn-soft btn-sm"
                  onClick={() => onUndoReject(item)}>Вернуть в работу</button>
              </span>
            ) : auto ? (
              <span className="res-acts">
                <button type="button" className="btn btn-primary btn-sm"
                  disabled={item.suggestedIngredientId == null}
                  onClick={() => onConfirm(item)}>Подтвердить</button>
                <button type="button" className="btn btn-ghost btn-sm"
                  onClick={() => onReject(item)}>Отклонить</button>
              </span>
            ) : (
              <span className="res-acts">
                <button type="button" className="btn btn-soft btn-sm" onClick={() => onCreate(item)}>Создать продукт</button>
                {candidates.slice(0, 3).map((c) => c.id != null ? (
                  <button key={String(c.id)} type="button" className="btn btn-primary btn-sm"
                    onClick={() => onPick(item, c.id!)}>
                    Связать с «{c.name}»
                  </button>
                ) : null)}
                {candidates.length === 0 ? (
                  <button type="button" className="btn btn-primary btn-sm" disabled>Связать</button>
                ) : null}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
