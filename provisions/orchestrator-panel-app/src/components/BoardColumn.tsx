/* D3 · колонка доски: шапка, WIP, релизные действия, карточки со стеком эпика и DnD. */
import { Fragment, type DragEvent } from 'react';
import { EpicStack } from './EpicStack';
import { ReleaseActions } from './ReleaseActions';
import { TaskCard } from './TaskCard';
import { usePanel } from './panelStore';
import type { ColumnId, PanelCard, PanelColumn } from './panelData';

export interface BoardDnd {
  draggingId: string | null;
  drop: { columnId: ColumnId; beforeId: string | null } | null;
  onCardDragStart: (cardId: string) => (event: DragEvent<HTMLAnchorElement>) => void;
  onCardDragEnd: () => void;
  onCardDragOver: (columnId: ColumnId, beforeId: string) => void;
  onColumnDragOver: (columnId: ColumnId) => void;
  onColumnDrop: (columnId: ColumnId) => void;
  onColumnDragLeave: (columnId: ColumnId, event: DragEvent<HTMLDivElement>) => void;
}

interface BoardColumnProps {
  column: PanelColumn;
  cards: PanelCard[];
  dnd: BoardDnd;
}

export function BoardColumn({ column, cards, dnd }: BoardColumnProps) {
  const { state, openCard, openNewCard } = usePanel();
  const isDrop = dnd.drop?.columnId === column.id;

  return (
    <>
      <section
        className={'column ' + (column.id === 'triage' ? 'col-triage' : 'col-standard')}
        data-col={column.key}
        aria-label={column.title}
      >
        <div className="col-head">
          <span className="col-name">{column.title}</span>
          <span className="count-chip">{cards.length}</span>
          {column.wip != null ? (
            <span className="col-wip">
              {cards.length} / {column.wip}
            </span>
          ) : null}
          <button
            className="col-add"
            type="button"
            onClick={() => openNewCard(column.id)}
            aria-label={'Добавить карточку в ' + column.title}
          >
            <i className="i i-plus" aria-hidden="true" />
          </button>
          <label
            className="col-fold"
            htmlFor={'col-' + column.key}
            title={'Свернуть колонку ' + column.title}
            aria-label={'Свернуть колонку ' + column.title}
          >
            <i className="i i-chev-left" aria-hidden="true" />
          </label>
        </div>

        {column.id === 'pre_release' ? <ReleaseActions /> : null}

        <div
          className={'col-body' + (isDrop ? ' is-drop' : '')}
          onDragOver={(event) => {
            event.preventDefault();
            dnd.onColumnDragOver(column.id);
          }}
          onDragLeave={(event) => dnd.onColumnDragLeave(column.id, event)}
          onDrop={(event) => {
            event.preventDefault();
            dnd.onColumnDrop(column.id);
          }}
        >
          {cards.map((card) => (
            <Fragment key={card.id}>
              {isDrop && dnd.drop?.beforeId === card.id ? <div className="d1-drop-line" /> : null}
              <div
                className="board-card"
                onDragOver={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  dnd.onCardDragOver(column.id, card.id);
                }}
              >
                {state.epicChildren[card.id] ? (
                  <EpicStack card={card} />
                ) : (
                  <TaskCard
                    id={card.id}
                    type={card.type}
                    priority={card.priority}
                    size={card.size}
                    status={card.status}
                    agent={card.agent}
                    time={'~' + card.estimate + ' мин'}
                    title={card.title}
                    epic={card.epic}
                    epicRole={card.epicRole}
                    reason={card.reason}
                    unread={card.unread ? card.unread + ' непрочитанных' : ''}
                    onOpen={() => openCard(card.id)}
                    onDragStart={dnd.onCardDragStart(card.id)}
                    onDragEnd={dnd.onCardDragEnd}
                    dragging={dnd.draggingId === card.id}
                  />
                )}
              </div>
            </Fragment>
          ))}
          {isDrop && dnd.drop?.beforeId === null ? <div className="d1-drop-line" /> : null}
        </div>
      </section>

      <label
        className="col-collapsed"
        data-col={column.key}
        htmlFor={'col-' + column.key}
        title={'Развернуть колонку ' + column.title}
        aria-label={'Развернуть ' + column.title + ', ' + cards.length + ' карточек'}
      >
        <span className="col-collapsed-n">{cards.length}</span>
        <span className="col-collapsed-label">{column.title}</span>
        <i className="i i-chev-right col-collapsed-chevron" aria-hidden="true" />
      </label>
    </>
  );
}
