import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { lockBodyScroll, unlockBodyScroll } from '../../../components/Modal';
import type { ResolutionItem } from '../../../types/resolution';
import { trapTab } from '../../../utils/focusTrap';
import { isTopOverlay, popOverlay, pushOverlay } from '../../../utils/overlayStack';

import { rankProducts } from './resolutionRows';

export interface SimpleProduct {
  id: string | number;
  name: string;
  unit: string;
}

export interface ResolutionLinkSheetProps {
  item: ResolutionItem;
  products: SimpleProduct[];
  busy?: boolean;
  /** Выбрать продукт: закрывает лист и связывает (POST /admin/resolution/apply). */
  onPick: (item: ResolutionItem, ingredientId: string | number, productName: string) => void;
  /** «Создать продукт» — уводит в форму с предзаполненным названием. */
  onCreate: (item: ResolutionItem) => void;
  onClose: () => void;
}

/**
 * k1614 (шаг 2): лист «Связать название» — 1:1 `m-resolution.html:24-31` + `openLink()`.
 *
 * Разметка и тексты макета: `.overlay.is-open > .sheet` → `.sheet-h` (заголовок, саб,
 * ✕ `.icon-btn`) → `.sheet-b` (`.field` с поиском + `#lk-list` строк `.row` с «Выбрать»)
 * → `.sheet-f` («Отмена» / «Создать продукт», оба `flex:1`).
 *
 * Отличия от макета (в `<script>` это заглушки) и почему:
 *  • поиск РАБОТАЕТ: в макете `filter(... || true)` — фильтра нет, всегда 4 продукта;
 *    здесь — подстрока по названию, чтобы по 443 продуктам можно было найти нужный;
 *  • «Создать продукт» открывает форму (`POST /admin/products` требует категорию и
 *    единицу), а не создаёт продукт одним кликом;
 *  • поведение оверлея — проекта: портал в body, блокировка скролла, Esc закрывает
 *    верхний оверлей, Tab заперт в листе, фокус возвращается на «Связать».
 */
export default function ResolutionLinkSheet({
  item,
  products,
  busy,
  onPick,
  onCreate,
  onClose,
}: ResolutionLinkSheetProps) {
  const [query, setQuery] = useState('');
  const inputId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const restoreTo = useRef<HTMLElement | null>(null);

  useEffect(() => {
    restoreTo.current = document.activeElement as HTMLElement | null;
    const entry = pushOverlay();
    lockBodyScroll();
    // Фокус — в сам лист, а не в поле: в макете поиск не в фокусе (иначе `:focus`
    // перекрашивал бы рамку `.inp` и ломал паритет).
    sheetRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopOverlay(entry)) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      popOverlay(entry);
      unlockBodyScroll();
      restoreTo.current?.focus?.({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const options = rankProducts(products, item.displayName, query);

  return createPortal(
    <div className="res-link">
      <div
        className="overlay is-open"
        data-testid="resolution-link-overlay"
        onClick={onClose}
        onKeyDown={(e) => trapTab(e, sheetRef.current)}
      >
        <div
          ref={sheetRef}
          className="sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Связать название"
          tabIndex={-1}
          data-testid="resolution-link-sheet"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sheet-h">
            <div>
              <div className="sheet-title">Связать название</div>
              <div className="sheet-sub">{item.displayName}</div>
            </div>
            <button type="button" className="icon-btn" aria-label="Закрыть" onClick={onClose}>
              ✕
            </button>
          </div>

          <div className="sheet-b">
            <div className="field">
              <label htmlFor={inputId}>Продукт</label>
              <input
                id={inputId}
                className="inp inp-plain"
                placeholder="Найти в справочнике"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
                data-testid="resolution-link-search"
              />
            </div>
            <div id="lk-list">
              {options.map((p) => (
                <div className="row" key={String(p.id)}>
                  <div className="row-name">{p.name}</div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => onPick(item, p.id, p.name)}
                  >
                    Выбрать
                  </button>
                </div>
              ))}
              {options.length === 0 ? (
                <div className="empty" data-testid="resolution-link-empty">
                  Ничего не найдено — создайте продукт с этим названием.
                </div>
              ) : null}
            </div>
          </div>

          <div className="sheet-f">
            <button type="button" className="btn btn-soft" onClick={onClose}>Отмена</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onCreate(item)}>
              Создать продукт
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
