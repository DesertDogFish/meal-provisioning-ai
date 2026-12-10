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
    <article className={`sync-row${open ? ' is-open' : ''}`} data-id={row.id} data-kind={row.kind} data-testid="sync-row">
      <button
        type="button"
        className="sync-row-head"
        aria-expanded={open}
        aria-controls={`sync-body-${row.id}`}
        onClick={onToggle}
        data-toggle
      >
        <span className="sync-row-ic"><SyncIcon name={row.icon} /></span>
        <span className="sync-row-main">
          <span className="sync-row-title">{row.title}</span>
        </span>
        <span className="sync-row-right">{row.right}</span>
        <SyncIcon name="chevron" className="sync-caret" />
      </button>
      <div className="sync-row-body" id={`sync-body-${row.id}`} hidden={!open}>
        <ul className="sync-diff">
          {row.details.map((d) => (
            <li key={d.n}><span className="n">{d.n}</span><span className="v">{d.v}</span></li>
          ))}
        </ul>
        {row.error && <p className="sync-err">{row.error}</p>}
        {row.actions.length > 0 && (
          <div className="sync-actions">
            {row.actions.includes('retry') && (
              <button type="button" className="sync-tbtn" onClick={onRetry} data-act="retry">Повторить</button>
            )}
            {row.actions.includes('remove') && (
              <button type="button" className="sync-tbtn is-danger" onClick={onRemove} data-act="remove">Снять</button>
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
