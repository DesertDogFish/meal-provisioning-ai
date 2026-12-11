import { Link } from 'react-router-dom';

import type { QueueRow } from '../../sync/syncQueueModel';

import SyncIcon from './SyncIcon';

interface Props {
  title: string;
  rows: QueueRow[];
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onRetry: (row: QueueRow) => void;
  onRemove: (row: QueueRow) => void;
}

function Row({ row, open, onToggle, onRetry, onRemove }: {
  row: QueueRow; open: boolean; onToggle: () => void; onRetry: () => void; onRemove: () => void;
}) {
  return (
    <article
      className={`sync-row${open ? ' is-open' : ''}${row.current ? ' is-current' : ''}`}
      data-id={row.id}
      data-kind={row.kind}
      data-current={row.current ? '1' : undefined}
      data-testid={`sync-row-${row.id}`}
    >
      <button
        type="button"
        className="sync-row-head"
        aria-expanded={open}
        aria-controls={`sync-body-${row.id}`}
        onClick={onToggle}
        data-toggle
        data-testid={`sync-row-toggle-${row.id}`}
      >
        <span className="sync-row-ic"><SyncIcon name={row.icon} /></span>
        <span className="sync-row-main">
          <span className="sync-row-title">{row.title}</span>
        </span>
        {row.current
          ? <span className="sync-row-right is-live"><span className="dot" aria-hidden />сейчас</span>
          : row.right ? <span className="sync-row-right">{row.right}</span> : null}
        <SyncIcon name="chevron" className="sync-caret" />
      </button>
      <div className="sync-row-body" id={`sync-body-${row.id}`} hidden={!open}>
        {row.details.length > 0 && (
          <ul className="sync-diff">
            {row.details.map((d) => (
              <li key={`${d.n}:${d.v}`}>
                <span className="n">{d.n}</span>
                <span className="v" data-k={d.k}>{d.v}</span>
              </li>
            ))}
          </ul>
        )}
        {row.error && <p className="sync-err">{row.error}</p>}
        {!row.current && row.actions.length > 0 && (
          <div className="sync-actions">
            {row.actions.includes('retry') && (
              <button
                type="button"
                className="sync-tbtn"
                onClick={onRetry}
                data-act="retry"
                data-testid={`sync-row-retry-${row.id}`}
              >
                Повторить
              </button>
            )}
            {row.actions.includes('remove') && (
              <button
                type="button"
                className="sync-tbtn is-danger"
                onClick={onRemove}
                data-act="remove"
                data-testid={`sync-row-remove-${row.id}`}
              >
                Снять
              </button>
            )}
            {row.actions.includes('trip') && row.tripId && (
              <Link className="sync-link" to={`/trips/${row.tripId}`}>
                Открыть поход<span aria-hidden>→</span>
              </Link>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

/** Секция очереди `m-sync.html` → `.sync-sec` + `.sync-list`. */
export default function SyncQueueSection({ title, rows, expanded, onToggle, onRetry, onRemove }: Props) {
  if (!rows.length) return null;
  return (
    <section className="sync-sec">
      <div className="sync-sec-head"><span className="sync-sec-title">{title}</span></div>
      <div className="sync-list">
        {rows.map((row) => (
          <Row
            key={row.id}
            row={row}
            open={expanded.has(row.id)}
            onToggle={() => onToggle(row.id)}
            onRetry={() => onRetry(row)}
            onRemove={() => onRemove(row)}
          />
        ))}
      </div>
    </section>
  );
}
