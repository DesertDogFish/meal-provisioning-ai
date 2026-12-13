import type { ResolutionItem } from '../../types/resolution';
import { candidateLabel, similarCandidates } from '../../utils/resolutionView';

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
  /** k1614 (шаг 3): «по вкусу» — продукт в покупке, граммов нет. */
  onToggleTaste: (item: ResolutionItem) => void;
  /** k1614 (шаг 3): «Отложить» — убрать из работы, не теряя название. */
  onToggleDefer: (item: ResolutionItem) => void;
  /** Какие пометки уже стоят (по nameNorm) — для подписи «Вернуть». */
  isTaste?: (norm: string) => boolean;
  isDeferred?: (norm: string) => boolean;
  /**
   * k1614: открыть «Связать название» — поиск по всему справочнику.
   * Без колбэка (изолированный рендер) кнопка не рисуется: вести ей некуда.
   */
  onOpenLink?: (item: ResolutionItem) => void;
}

/**
 * k1193: строки незнакомых названий. k1697: у строки теперь есть действие по
 * статусу — подтвердить/отклонить предложенное автоматом, вернуть отклонённое,
 * связать с любым из похожих продуктов или создать новый.
 */
export default function ResolutionListPanel({
  items, onPick, onCreate, onConfirm, onReject, onUndoReject,
  onToggleTaste, onToggleDefer, isTaste, isDeferred, onOpenLink,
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
                  : candidates[0] ? ` · похоже на ${candidateLabel(item, candidates[0])}` : ''}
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
                {/* k1614 (шаг 3): вход в статусы клиента. Раньше обработчики
                    «по вкусу»/«Отложить» существовали, но кнопок не было ни в
                    одном виде — до «По вкусу»/«Отложенные» нельзя было дойти. */}
                <button type="button" className="btn btn-ghost btn-sm"
                  aria-pressed={isTaste?.(item.nameNorm) ?? false}
                  onClick={() => onToggleTaste(item)}
                  data-testid={`resolution-taste-${item.nameNorm}`}>
                  {isTaste?.(item.nameNorm) ? 'Вернуть из «по вкусу»' : 'По вкусу'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm"
                  aria-pressed={isDeferred?.(item.nameNorm) ?? false}
                  onClick={() => onToggleDefer(item)}
                  data-testid={`resolution-defer-${item.nameNorm}`}>
                  {isDeferred?.(item.nameNorm) ? 'Вернуть из отложенных' : 'Отложить'}
                </button>
                {candidates.slice(0, 3).map((c) => c.id != null ? (
                  <button key={String(c.id)} type="button" className="btn btn-primary btn-sm"
                    onClick={() => onPick(item, c.id!)}>
                    Связать с «{c.name}»
                  </button>
                ) : null)}
                {/* k1614: было disabled-«Связать», которое нечем нажать. Теперь —
                    вход в поиск по справочнику: кандидаты покрывают лишь 3 похожих,
                    а связать надо любой из 443 продуктов. */}
                {onOpenLink ? (
                  <button type="button" className="btn btn-primary btn-sm"
                    onClick={() => onOpenLink(item)}
                    data-testid={`resolution-link-open-${item.nameNorm}`}>
                    Связать…
                  </button>
                ) : candidates.length === 0 ? (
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
