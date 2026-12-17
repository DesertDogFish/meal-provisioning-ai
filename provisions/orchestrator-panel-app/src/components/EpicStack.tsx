/* D3 · стек эпика: дети с ордером, доступность по prev, перестановка ордера и добавление. */
import { TaskCard } from './TaskCard';
import { COLUMNS } from './panelData';
import { epicChildLock, usePanel } from './panelStore';
import type { PanelCard } from './panelData';

function columnTitle(id: PanelCard['columnId']): string {
  return COLUMNS.find((c) => c.id === id)?.title ?? id;
}

export function EpicStack({ card }: { card: PanelCard }) {
  const { state, toggleEpic, reorderEpic, openCard, openNewCard } = usePanel();
  const children = state.epicChildren[card.id] ?? [];
  const open = Boolean(state.epicOpen[card.id]);

  return (
    <div className={'d1-epic' + (open ? ' is-open is-opening' : '')}>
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
        stack={String(children.length)}
        reason={card.reason}
        onOpen={() => toggleEpic(card.id)}
      />

      {open ? (
        <div className="d1-epic-children">
          <div className="d1-epic-children-inner">
            {children.map((child, index) => {
              const childCard = state.cards.find((c) => c.id === child.cardId);
              if (!childCard) return null;
              const lock = epicChildLock(children, index, state.cards);
              return (
                <div className={'d1-epic-child' + (lock.locked ? ' is-locked' : '')} key={child.cardId}>
                  <span className={'d1-order' + (lock.locked ? ' is-locked' : '')} aria-hidden="true">
                    {lock.locked ? <i className="i i-lock" /> : child.order}
                  </span>
                  <div
                    className="d1-epic-child-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => openCard(childCard.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        openCard(childCard.id);
                      }
                    }}
                  >
                    <div className="d1-child-top">
                      <span className="tc-id">{childCard.id}</span>
                      <i className="i status-i" data-status={childCard.status} aria-hidden="true" />
                      <span className="d1-child-col">{columnTitle(childCard.columnId)}</span>
                    </div>
                    <span className="d1-child-title">{childCard.title}</span>
                    {lock.locked ? (
                      <span className="d1-lock" title={lock.reason}>
                        <i className="i i-lock" />
                      </span>
                    ) : null}
                  </div>
                  <div className="epic-order-actions">
                    <button
                      className="btn-icon"
                      type="button"
                      aria-label={'Поднять ' + childCard.id + ' в ордере'}
                      disabled={index === 0}
                      onClick={() => reorderEpic(card.id, child.cardId, -1)}
                    >
                      <i className="i i-arrow-up" aria-hidden="true" />
                    </button>
                    <button
                      className="btn-icon"
                      type="button"
                      aria-label={'Опустить ' + childCard.id + ' в ордере'}
                      disabled={index === children.length - 1}
                      onClick={() => reorderEpic(card.id, child.cardId, 1)}
                    >
                      <i className="i i-arrow-down" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
            <button className="btn btn-secondary btn-sm epic-add" type="button" onClick={() => openNewCard('todo', card.id)}>
              <i className="i i-plus" aria-hidden="true" />
              Дочерняя карточка
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
