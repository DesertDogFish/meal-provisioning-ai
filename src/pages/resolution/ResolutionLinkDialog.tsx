import { useEffect, useMemo, useRef, useState } from 'react';

import Modal from '../../components/Modal';
import type { ResolutionItem } from '../../types/resolution';
import type { SimpleProduct } from '../mobile/resolution/ResolutionLinkSheet';
import { rankProducts } from '../mobile/resolution/resolutionRows';

/**
 * k1614: «Связать название» на ВЕБЕ — поиск по справочнику и выбор продукта.
 *
 * Зачем, если в веб-макете (resolution-web.html) этого контрола нет:
 * там кнопка «Связать» — заглушка (`data-ok` просто меняет строку в памяти), а
 * рядом список из 3 кандидатов. На реальных данных (259 названий, 443 продукта)
 * кандидаты часто не содержат нужный: без поиска название либо создаётся заново
 * (плодит дубли), либо не связывается вовсе. На телефоне эта задача уже решена
 * листом «Связать» (m-resolution.html:24-31, #lk-q «Найти в справочнике»).
 * Владелец: «если в макете чего-то нет — решай по логике». Логика: без поиска
 * связать произвольный продукт на вебе невозможно. Решение записано в
 * tasks/mock-port-names.md как отклонение от веб-макета.
 *
 * Форма — веб-модалка (Modal: портал, блокировка скролла, Esc, фокус-ловушка),
 * а не мобильный лист: .res-link стилизован только под ≤767 px.
 * Тексты и раскладка — те же, что в мобильном листе и в макете:
 * «Связать название», «Продукт», «Найти в справочнике», «Выбрать»,
 * подвал «Отмена» / «Создать продукт».
 */
export interface ResolutionLinkDialogProps {
  item: ResolutionItem;
  products: SimpleProduct[];
  busy?: boolean;
  /** Выбрать продукт: закрывает модалку и связывает (POST /admin/resolution/apply). */
  onPick: (item: ResolutionItem, ingredientId: string | number, productName: string) => void;
  /** «Создать продукт» — уводит в форму с предзаполненным названием. */
  onCreate: (item: ResolutionItem) => void;
  onClose: () => void;
}

/** Сколько продуктов показывать без поиска (как лист макета — 4). */
const SUGGEST_COUNT = 6;

export default function ResolutionLinkDialog({
  item, products, busy, onPick, onCreate, onClose,
}: ResolutionLinkDialogProps) {
  const [query, setQuery] = useState('');
  /* Фокус в поиск при открытии — но не через autoFocus: правило
     jsx-a11y-x/no-autofocus справедливо (автофокус ломает ожидания пользователя
     и прокрутку). Здесь это диалог, открытый ЯВНЫМ кликом по «Связать…», и
     поиск — единственное осмысленное поле, поэтому фокусируем после монтирования. */
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  /* Без запроса — похожие на название строки (rankProducts сортирует по схожести),
     с запросом — подстрока по справочнику (селф-фильтр, как в мобильном листе). */
  const matches = useMemo(
    () => rankProducts(products, item.displayName, query, SUGGEST_COUNT),
    [products, item.displayName, query],
  );

  return (
    <Modal onClose={onClose}>
      <div className="modal resolution-link-dialog" role="dialog" aria-modal="true" aria-label="Связать название" data-testid="resolution-link-dialog">
        <div className="modal-head">
          <div>
            <div className="modal-title">Связать название</div>
            <div className="modal-sub" data-testid="resolution-link-target">{item.displayName}</div>
          </div>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>

        <div className="modal-body resolution-link-dialog__body">
          <label className="field">
            <span className="field__label">Продукт</span>
            <input
              className="inp"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Найти в справочнике"
              aria-label="Найти продукт в справочнике"
              data-testid="resolution-link-search"
              ref={inputRef}
            />
          </label>

          {matches.length === 0 ? (
            <p className="resolution-link-dialog__empty" data-testid="resolution-link-empty">
              В справочнике ничего не нашлось — создайте продукт с этим названием.
            </p>
          ) : (
            <ul className="resolution-link-dialog__list" data-testid="resolution-link-list">
              {matches.map((p) => (
                <li key={String(p.id)} className="resolution-link-dialog__row">
                  <span className="resolution-link-dialog__name">{p.name}</span>
                  <span className="resolution-link-dialog__unit">{p.unit}</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => onPick(item, p.id, p.name)}
                    data-testid={'resolution-link-pick-' + p.id}
                  >
                    Выбрать
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="modal-foot">
          <button type="button" className="btn btn-soft" onClick={onClose}>Отмена</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onCreate(item)}
            data-testid="resolution-link-create"
          >
            Создать продукт
          </button>
        </div>
      </div>
    </Modal>
  );
}