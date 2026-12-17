/* D3 · доска: тулбар, строка скоупа, колонки, DnD, футер, модалки. */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BoardColumn, type BoardDnd } from './BoardColumn';
import { BoardToolbar } from './BoardToolbar';
import { ConfirmDialog } from './ConfirmDialog';
import { NewCardModal } from './NewCardModal';
import { ReleaseModal } from './ReleaseModal';
import { usePanel } from './panelStore';
import { COLUMNS, POOL, STAGE_COLUMNS, type ColumnId } from './panelData';

const STAGE_TEXT: Record<string, string> = {
  idle: 'проверки не запускались',
  'checks-running': 'проверки идут',
  'checks-green': 'проверки зелёные',
  pushed: 'залит, ждёт ПР',
  pr: 'ПР создан',
  merged: 'смержен',
};

export function BoardView() {
  const { state, move, toggleColumn } = usePanel();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ columnId: ColumnId; beforeId: string | null } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ left: 0, max: 0 });

  const release = state.releases.find((r) => r.id === state.activeRelease);
  const preCards = state.cards.filter(
    (c) => c.columnId === 'pre_release' && (!release?.id || c.release === release.id),
  ).length;

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const update = () => setScroll({ left: element.scrollLeft, max: element.scrollWidth - element.clientWidth });
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [state.collapsed]);

  function visible(columnId: ColumnId) {
    let list = state.cards.filter((card) => card.columnId === columnId);
    if (state.mode === 'release' && release && STAGE_COLUMNS.includes(columnId)) {
      list = list.filter((card) => !card.release || card.release === release.id || card.epicRole === 'parent');
    }
    if (state.search) {
      const query = state.search.toLowerCase();
      list = list.filter((card) => (card.id + ' ' + card.title + ' ' + card.agent).toLowerCase().includes(query));
    }
    if (state.typeFilter) list = list.filter((card) => card.type === state.typeFilter);
    return list;
  }

  const dnd: BoardDnd = {
    draggingId,
    drop,
    onCardDragStart: (cardId) => (event) => {
      event.dataTransfer.setData('text/plain', cardId);
      event.dataTransfer.effectAllowed = 'move';
      setDraggingId(cardId);
    },
    onCardDragEnd: () => {
      setDraggingId(null);
      setDrop(null);
    },
    onCardDragOver: (columnId, beforeId) => setDrop({ columnId, beforeId }),
    onColumnDragOver: (columnId) =>
      setDrop((prev) => (prev?.columnId === columnId ? prev : { columnId, beforeId: null })),
    onColumnDrop: (columnId) => {
      if (draggingId) move(draggingId, columnId, drop?.beforeId ?? null);
      setDraggingId(null);
      setDrop(null);
    },
    onColumnDragLeave: (columnId, event) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      setDrop((prev) => (prev?.columnId === columnId ? null : prev));
    },
  };

  const scopeText = release?.id
    ? release.locked
      ? 'скоуп закреплён'
      : 'скоуп не закреплён (в Pre-release ' + preCards + '/' + release.scope + ')'
    : 'режим Канбан без релиза';
  const activeFilters = [
    release?.id ? 'Релиз: ' + release.label : '',
    state.typeFilter ? 'Тип: ' + state.typeFilter : '',
    state.search ? 'Поиск: ' + state.search : '',
  ].filter(Boolean);

  const arrowStep = 288;

  return (
    <section className="surface-panel board" aria-label="Доска оркестратора">
      <BoardToolbar />

      <div className="scope-line" aria-label="Статус релиза">
        <span className="scope-dot" aria-hidden="true" />
        <span>{release?.label ?? 'Канбан'}</span>
        <span className="sep">·</span>
        <span>{scopeText}</span>
        <span className="sep">·</span>
        <span>{STAGE_TEXT[state.prerelease.stage]}</span>
        {state.mode === 'release' ? <span className="tag">режим Релиз: скоуп не пополняется сам</span> : null}
        {state.prerelease.blocked ? <span className="tag">мержи заблокированы</span> : null}
      </div>

      {state.stopped ? (
        <div className="stop-line">
          <i className="i i-alert" aria-hidden="true" />
          Стоп включён: этапы не берут новые карточки · текущие доделывают этап и встают Suspended
        </div>
      ) : null}

      {activeFilters.length ? (
        <div className="filters-bar" aria-label="Активные фильтры">
          {activeFilters.map((label) => (
            <span className="filter-chip" key={label}>
              {label}
            </span>
          ))}
        </div>
      ) : null}

      <div className="board-viewport">
        <div
          className="board-scroll"
          ref={scrollRef}
          onScroll={(event) =>
            setScroll({
              left: event.currentTarget.scrollLeft,
              max: event.currentTarget.scrollWidth - event.currentTarget.clientWidth,
            })
          }
          aria-label="Колонки доски, прокрутка по горизонтали"
        >
          {COLUMNS.map((column) => (
            <input
              key={column.id}
              className="col-toggle"
              type="checkbox"
              id={'col-' + column.key}
              checked={!state.collapsed[column.id]}
              onChange={() => toggleColumn(column.id)}
              aria-label={'Показывать колонку ' + column.title}
            />
          ))}
          <div className="columns">
            {COLUMNS.map((column) => (
              <BoardColumn key={column.id} column={column} cards={visible(column.id)} dnd={dnd} />
            ))}
          </div>
        </div>
        <button
          className="board-arrow board-arrow--prev"
          type="button"
          aria-label="Прокрутить доску влево"
          title="Влево"
          hidden={scroll.max <= 2}
          disabled={scroll.left <= 1}
          onClick={() => scrollRef.current?.scrollBy({ left: -arrowStep, behavior: 'smooth' })}
        >
          <i className="i i-chev-left" aria-hidden="true" />
        </button>
        <button
          className="board-arrow board-arrow--next"
          type="button"
          aria-label="Прокрутить доску вправо"
          title="Вправо"
          hidden={scroll.max <= 2}
          disabled={scroll.left >= scroll.max - 1}
          onClick={() => scrollRef.current?.scrollBy({ left: arrowStep, behavior: 'smooth' })}
        >
          <i className="i i-chev-right" aria-hidden="true" />
        </button>
      </div>

      <footer className="panel-footer">
        <div className="footer-meta">
          <span>карточек {state.cards.length}</span>
          <span className="sep">·</span>
          <span>в работе {state.cards.filter((c) => c.columnId === 'in_progress').length}</span>
          <span className="sep">·</span>
          <span>пул {POOL.busy}/{POOL.total}</span>
          <span className="sep">·</span>
          <span className="footer-guard">
            <i className="i i-shield" aria-hidden="true" />
            guard ok
          </span>
          <span className="sep footer-agents-sep">·</span>
          <span className="footer-agents">агенты: coder-1m идёт (edit, сейчас) · coder-2j висит 12 мин</span>
        </div>
        <Link className="btn btn-secondary btn-sm" to="/tick-report">
          <i className="i i-activity" aria-hidden="true" />
          Отчёт тика
        </Link>
      </footer>

      {state.modal?.kind === 'new-card' ? <NewCardModal /> : null}
      {state.modal?.kind === 'release' ? <ReleaseModal /> : null}
      {state.confirm ? <ConfirmDialog /> : null}
    </section>
  );
}
