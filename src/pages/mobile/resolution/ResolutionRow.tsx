import type { ResolutionItem } from '../../../types/resolution';

import { rowHint, rowResult } from './resolutionRows';

export interface ResolutionRowProps {
  item: ResolutionItem;
  /** true — таб «Решённые»: вместо кнопок подпись результата ('.res-result'). */
  done: boolean;
  busy?: boolean;
  /** «Связать» — открыть лист выбора продукта (k1614, шаг 2). */
  onLink: (item: ResolutionItem) => void;
  onCreate: (item: ResolutionItem) => void;
  /** k1697: подтвердить предложение AUTO_LINKED. */
  onConfirm: (item: ResolutionItem) => void;
  /** k1697: отклонить связь. */
  onReject: (item: ResolutionItem) => void;
  /** k1697: вернуть отклонённое. */
  onUndoReject: (item: ResolutionItem) => void;
}

/**
 * k1614: одна строка '.row' внутри '.card' — разметка 'm-resolution.html:49-53'.
 *
 * k1697: у строки есть действие по статусу. Подтверждение AUTO_LINKED и
 * отклонение живут здесь же (а не только на вебе): решение владельца —
 * «веб-версия разбор тоже умеет», но мобильный экран остаётся рабочим.
 *
 * «Связать» в макете открывает лист «Связать название» всегда ('openLink'), даже
 * когда похожих продуктов нет — поэтому кнопка активна для любой строки.
 */
export default function ResolutionRow({
  item, done, busy, onLink, onCreate, onConfirm, onReject, onUndoReject,
}: ResolutionRowProps) {
  const auto = item.status === 'AUTO_LINKED';
  const rejected = item.status === 'REJECTED';

  return (
    <div className="row row--stack" data-name-norm={item.nameNorm} data-status={item.status}>
      <div className="row-name">
        {item.displayName}
        {done ? null : <div className="row-meta">{rowHint(item)}</div>}
      </div>
      <div className="row-acts">
        {done ? (
          <>
            <span className="res-result">{rowResult(item)}</span>
            {rejected ? (
              <button type="button" className="btn btn-soft btn-sm" disabled={busy}
                onClick={() => onUndoReject(item)}>Вернуть</button>
            ) : null}
          </>
        ) : auto ? (
          <>
            <button type="button" className="btn btn-primary btn-sm"
              disabled={busy || item.suggestedIngredientId == null}
              onClick={() => onConfirm(item)}>Подтвердить</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
              onClick={() => onReject(item)}>Отклонить</button>
            <button type="button" className="btn btn-soft btn-sm" disabled={busy}
              onClick={() => onLink(item)}>Другой продукт</button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-soft btn-sm" disabled={busy}
              onClick={() => onCreate(item)}>
              Создать продукт
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy}
              onClick={() => onLink(item)}>
              Связать
            </button>
          </>
        )}
      </div>
    </div>
  );
}
