import type { ResolutionItem } from '../../../types/resolution';

import { rowHint, rowResult } from './resolutionRows';

export interface ResolutionRowProps {
  item: ResolutionItem;
  /** true — таб «Решённые»: вместо кнопок подпись результата (`.res-result`). */
  done: boolean;
  busy?: boolean;
  /** «Связать» — открыть лист выбора продукта (k1614, шаг 2). */
  onLink: (item: ResolutionItem) => void;
  onCreate: (item: ResolutionItem) => void;
}

/**
 * k1614: одна строка `.row` внутри `.card` — разметка `m-resolution.html:49-53`.
 *
 * Макет верстает строку инлайновыми `flex-direction:column;align-items:stretch;
 * gap:8px` и обёрткой действий `display:flex;gap:8px;flex-wrap:wrap`; здесь те же
 * значения классами `.row--stack` / `.row-acts` (инлайн-стили запрещены, §0.2).
 *
 * «Связать» в макете открывает лист «Связать название» всегда (`openLink`), даже
 * когда похожих продуктов нет — поэтому кнопка активна для любой строки.
 */
export default function ResolutionRow({ item, done, busy, onLink, onCreate }: ResolutionRowProps) {
  return (
    <div className="row row--stack" data-name-norm={item.nameNorm}>
      <div className="row-name">
        {item.displayName}
        {done ? null : <div className="row-meta">{rowHint(item)}</div>}
      </div>
      <div className="row-acts">
        {done ? (
          <span className="res-result">{rowResult(item)}</span>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-soft btn-sm"
              disabled={busy}
              onClick={() => onCreate(item)}
            >
              Создать продукт
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={() => onLink(item)}
            >
              Связать
            </button>
          </>
        )}
      </div>
    </div>
  );
}
