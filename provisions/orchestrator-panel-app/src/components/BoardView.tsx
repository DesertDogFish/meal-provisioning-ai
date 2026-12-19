/* D3 · доска: тулбар, строка скоупа, колонки, DnD, футер, модалки, Triage-разбор. */
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  createMockTriageTransport,
  createTriageApi,
  type MockTriageTransport,
  type TriageApi,
  type TriageApplyResult,
  type TriageCard,
} from '../api/triage';
import { BoardColumn, type BoardDnd } from './BoardColumn';
import { BoardToolbar } from './BoardToolbar';
import { ConfirmDialog } from './ConfirmDialog';
import { NewCardModal } from './NewCardModal';
import { ReleaseModal } from './ReleaseModal';
import { TriageFlyout } from './TriageFlyout';
import { moveProblem, usePanel } from './panelStore';
import { COLUMNS, POOL, SIZE_ESTIMATE, STAGE_COLUMNS, nextCardId, type ColumnId, type PanelCard } from './panelData';

const STAGE_TEXT: Record<string, string> = {
  idle: 'проверки не запускались',
  'checks-running': 'проверки идут',
  'checks-green': 'проверки зелёные',
  pushed: 'залит, ждёт ПР',
  pr: 'ПР создан',
  merged: 'смержен',
};

/** Открытый разбор Triage: какая карточка, клиент и мок-транспорт (из него - применённые дети). */
interface TriageSession {
  cardId: string;
  api: TriageApi;
  transport: MockTriageTransport;
}

const TRIAGE_MOUNT_CSS = `
.triage-mount { position: absolute; inset: 0; z-index: 30; pointer-events: none; }
.triage-mount .sb-flyout { display: flex; pointer-events: auto; }
`;

export function BoardView() {
  const { state, move, toggleColumn, addCard, toast } = usePanel();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ columnId: ColumnId; beforeId: string | null } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ left: 0, max: 0 });
  const [triage, setTriage] = useState<TriageSession | null>(null);
  const triageCardId = triage?.cardId ?? null;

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

  /** Открыть разбор: мок-транспорт сеется текущими карточками Triage, пулом и WIP. */
  function openTriage(cardId: string) {
    if (triageCardId === cardId) return;
    const cards: TriageCard[] = state.cards
      .filter((card) => card.columnId === 'triage')
      .map((card) => ({
        id: card.id,
        title: card.title,
        column: 'triage',
        priority: card.priority,
        size: card.size,
        estimateMin: card.estimate,
        reason: card.reason ?? null,
      }));
    const transport = createMockTriageTransport({
      seed: {
        cards,
        models: POOL.models.map((model) => ({
          id: model.name.toLowerCase(),
          label: model.label,
          workers: model.count,
          free: Math.max(0, model.count - model.busy),
        })),
        wip: {
          limit: COLUMNS.find((column) => column.id === 'in_progress')?.wip ?? 3,
          inProgress: state.cards.filter((card) => card.columnId === 'in_progress').length,
        },
      },
    });
    setTriage({ cardId, api: createTriageApi(transport), transport });
  }

  /** Закрыть разбор и вернуть фокус карточке: после применения она уже в Todo. */
  const closeTriage = useCallback(() => {
    if (!triageCardId) return;
    setTriage(null);
    document.querySelector<HTMLElement>('a.task-card[aria-label^="' + triageCardId + ':"]')?.focus();
  }, [triageCardId]);

  useEffect(() => {
    if (!triageCardId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      closeTriage();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [triageCardId, closeTriage]);

  /** После разбора: карточка в Todo локально, дочерние - новыми карточками на доске. */
  function applyTriageResult(result: TriageApplyResult) {
    if (result.outcome !== 'todo') return;
    const parent = state.cards.find((card) => card.id === result.cardId);
    if (!parent) return;
    const problem = moveProblem(state, parent, 'todo');
    if (problem) {
      toast('warning', 'Разбор применён, но карточка осталась в Triage', problem.text);
      return;
    }
    const children = triage?.transport.snapshot().applied.at(-1)?.children ?? [];
    move(result.cardId, 'todo');
    const firstId = Number(nextCardId(state.cards).slice(1));
    children.forEach((child, index) => {
      addCard({
        id: 'k' + (firstId + index),
        columnId: 'todo',
        type: parent.type,
        priority: parent.priority,
        size: child.estimate,
        status: 'waiting',
        agent: parent.agent,
        estimate: SIZE_ESTIMATE[child.estimate],
        title: child.title,
        description: child.note,
      });
    });
  }

  /** Клик по карточке Triage открывает разбор, а не drawer: перехватываем до TaskCard. */
  function onBoardClickCapture(event: MouseEvent<HTMLElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const card = target.closest('a.task-card');
    if (!card || card.closest('section.column')?.getAttribute('data-col') !== 'triage') return;
    const cardId = (card.getAttribute('aria-label') ?? '').split(':')[0].trim();
    if (!cardId) return;
    event.preventDefault();
    event.stopPropagation();
    openTriage(cardId);
  }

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
    <section className="surface-panel board" aria-label="Доска оркестратора" onClickCapture={onBoardClickCapture}>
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
        {triage ? (
          <div className="triage-mount">
            <style>{TRIAGE_MOUNT_CSS}</style>
            <TriageFlyout
              cardId={triage.cardId}
              api={triage.api}
              onClose={closeTriage}
              onApplied={applyTriageResult}
            />
          </div>
        ) : null}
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