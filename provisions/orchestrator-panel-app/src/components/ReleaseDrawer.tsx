/* k5223 · drawer релиза из экрана «Релизы»: версия, статус, даты и карточки
   релиза с колонкой; клик по карточке открывает её drawer. Esc закрывает
   верхний drawer, а фокус возвращает вызывающий элемент (строка релиза или
   карточка). Сырые экраны владельца не переписываются: drawer собран из
   классов дизайн-системы (app.css), как ReviewDrawer и journal-drawer. */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RELEASE_STATUS_LABELS,
  columnLabel,
  formatReleaseDate,
  type Release,
  type ReleaseCard,
  type ReleaseStatus,
} from '../api/releases';

/* новые элементы этого среза: у макета владельца их ещё нет */
const RELEASE_DRAWER_CSS = `
.release-drawer { width: 520px; }
.release-card-drawer { width: 460px; }
.release-drawer-meta { display: grid; gap: 6px; margin: 0 0 16px; }
.release-drawer-meta div { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
.release-drawer-meta dt { color: var(--text-muted); }
.release-drawer-meta dd { margin: 0; overflow-wrap: anywhere; }
.release-drawer-subtitle { margin: 0 0 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
.release-drawer-cards { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.release-drawer-card { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 10px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--bg); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.release-drawer-card:hover { border-color: var(--border-strong); background: var(--surface-2); }
.release-drawer-card:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.release-drawer-card-id { color: var(--accent-ink); font-weight: 600; white-space: nowrap; }
.release-drawer-card-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.release-drawer-card .release-column { margin-left: auto; }
`;

/** Чип статуса релиза: один владелец подписи и класса для экрана и drawer. */
export function ReleaseStatusChip({ status }: { status: ReleaseStatus }) {
  return <span className={'release-status is-' + status}>{RELEASE_STATUS_LABELS[status]}</span>;
}

function ReleaseMeta({ release }: { release: Release }) {
  return (
    <dl className="release-drawer-meta" aria-label="Даты и объём релиза">
      <div><dt>Начат</dt><dd>{formatReleaseDate(release.startedAt)}</dd></div>
      <div><dt>Опубликован</dt><dd>{formatReleaseDate(release.publishedAt)}</dd></div>
      <div><dt>Карточек</dt><dd>{release.cardCount}</dd></div>
    </dl>
  );
}

export interface ReleaseCardDrawerProps {
  card: ReleaseCard;
  release: Release;
  onClose: () => void;
}

/** Drawer карточки релиза: id, название, колонка и к какому релизу относится. */
export function ReleaseCardDrawer({ card, release, onClose }: ReleaseCardDrawerProps) {
  return (
    <aside className="drawer release-card-drawer" role="dialog" aria-modal="true" aria-label={'Карточка ' + card.cardId}>
      <div className="drawer-head">
        <button className="btn-icon drawer-close" type="button" aria-label="Закрыть" onClick={onClose} autoFocus>
          <i className="i i-x" aria-hidden="true" />
        </button>
        <div className="drawer-top">
          <span className="drawer-id">{card.cardId}</span>
          <span className="release-column">{columnLabel(card.column)}</span>
        </div>
        <h2 className="drawer-title">{card.title || 'Без названия'}</h2>
      </div>
      <div className="drawer-body">
        <dl className="release-drawer-meta" aria-label="Параметры карточки">
          <div><dt>Релиз</dt><dd>{release.version} · {release.id}</dd></div>
          <div><dt>Статус релиза</dt><dd>{RELEASE_STATUS_LABELS[release.status]}</dd></div>
        </dl>
      </div>
    </aside>
  );
}

export interface ReleaseDrawerProps {
  release: Release;
  cards: ReleaseCard[];
  /** Закрыть drawer; родитель возвращает фокус на строку релиза. */
  onClose: () => void;
}

export function ReleaseDrawer({ release, cards, onClose }: ReleaseDrawerProps) {
  const [card, setCard] = useState<ReleaseCard | null>(null);
  const cardTrigger = useRef<HTMLButtonElement | null>(null);

  const closeCard = useCallback(() => {
    setCard(null);
    cardTrigger.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (card) closeCard();
      else onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [card, closeCard, onClose]);

  return (
    <>
      <div className="backdrop" aria-hidden="true" onClick={card ? closeCard : onClose} />
      <style>{RELEASE_DRAWER_CSS}</style>
      <aside className="drawer release-drawer" role="dialog" aria-modal="true" aria-label={'Релиз ' + release.version}>
        <div className="drawer-head">
          <button className="btn-icon drawer-close" type="button" aria-label="Закрыть" onClick={onClose} autoFocus>
            <i className="i i-x" aria-hidden="true" />
          </button>
          <div className="drawer-top">
            <span className="drawer-id">{release.id}</span>
            <ReleaseStatusChip status={release.status} />
          </div>
          <h2 className="drawer-title">Релиз {release.version}</h2>
        </div>
        <div className="drawer-body">
          <ReleaseMeta release={release} />
          <h3 className="release-drawer-subtitle">Карточки релиза</h3>
          {cards.length ? (
            <ul className="release-drawer-cards" aria-label={'Карточки релиза ' + release.version}>
              {cards.map((item) => (
                <li key={item.cardId}>
                  <button
                    className="release-drawer-card"
                    type="button"
                    onClick={(event) => {
                      cardTrigger.current = event.currentTarget;
                      setCard(item);
                    }}
                  >
                    <span className="mono release-drawer-card-id">{item.cardId}</span>
                    <span className="release-drawer-card-title">{item.title || 'Без названия'}</span>
                    <span className="release-column">{columnLabel(item.column)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="feed-hint" role="status">В релизе нет карточек.</p>
          )}
        </div>
      </aside>
      {card ? <ReleaseCardDrawer card={card} release={release} onClose={closeCard} /> : null}
    </>
  );
}
