import type { DragEvent } from 'react';
import { resolveHref } from './links';

export interface TaskCardProps {
  href?: string;
  type?: string;
  priority?: string;
  status?: string;
  epic?: string;
  epicRole?: string;
  id: string;
  title: string;
  size?: string;
  reason?: string;
  agent: string;
  time: string;
  unread?: string;
  stack?: string;
  /** клик по карточке (вместо перехода по ссылке) */
  onOpen?: () => void;
  onDragStart?: (event: DragEvent<HTMLAnchorElement>) => void;
  onDragEnd?: (event: DragEvent<HTMLAnchorElement>) => void;
  dragging?: boolean;
}

export function TaskCard({
  href,
  type = 'feat',
  priority = 'P2',
  status = 'waiting',
  epic = '',
  epicRole = '',
  id,
  title,
  size = 'C1',
  reason = '',
  agent,
  time,
  unread = '',
  stack = '',
  onOpen,
  onDragStart,
  onDragEnd,
  dragging = false,
}: TaskCardProps) {
  return (
    <a
      className={'task-card' + (dragging ? ' is-dragging' : '')}
      href={resolveHref(href, '/03-card-drawer')}
      draggable={Boolean(onDragStart)}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={
        onOpen
          ? (event) => {
              event.preventDefault();
              onOpen();
            }
          : undefined
      }
      data-type={type}
      data-priority={priority}
      data-status={status}
      data-epic={epic}
      data-epic-role={epicRole}
      aria-label={`${id}: ${title}`}
    >
      <span className="tc-layers" aria-hidden="true">
        <i className="tc-layer l2" />
        <i className="tc-layer l1" />
      </span>

      <span className="task-card__surface">
        <span className="tc-top">
          <span className="tc-id">{id}</span>
          <span className="tc-crit">
            <i className="tc-crit-dot" aria-hidden="true" />
            {priority}
          </span>
          <span className="tc-c">{size}</span>
        </span>

        <span className="tc-title">{title}</span>

        <span className="tc-meta">
          <i
            className="i status-i tc-status"
            data-status={status}
            role="img"
            aria-label={`Статус: ${status}`}
            title={reason || undefined}
          />
          <span className="tc-agent">{agent}</span>
          <span className="tc-time">{time}</span>
          <span className="tc-unread">{unread}</span>
        </span>

        <span className="tc-stack" aria-hidden="true">
          <i className="tc-stack-layer a" />
          <i className="tc-stack-layer b" />
          <i className="tc-stack-layer c" />
          <span className="tc-stack-n">{stack}</span>
        </span>
      </span>
    </a>
  );
}
