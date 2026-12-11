import type { JournalEntry } from '../../sync/syncQueueModel';

const EMPTY_TEXT = 'Пока пусто. Здесь появятся записи, когда синхронизация что-то отправит или сольёт.';

/** Секция «Журнал» `m-sync.html` (sync.js: renderJournal). */
export default function SyncJournalSection({ entries, open, onToggle }: {
  entries: JournalEntry[];
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <section className="sync-sec" id="syncJournalWrap">
      <div className="sync-sec-head">
        <span className="sync-sec-title">Журнал</span>
        <span className="sync-sec-count" data-testid="sync-journal-count">{entries.length}</span>
        <button
          type="button"
          className="sync-sec-act"
          id="journalToggle"
          aria-expanded={open}
          aria-controls="syncJournal"
          onClick={onToggle}
          data-testid="sync-journal-toggle"
        >
          {open ? 'Скрыть' : 'Показать'}
        </button>
      </div>
      <div className="sync-journal" id="syncJournal" hidden={!open} data-testid="sync-journal">
        {entries.length === 0 && <div className="sync-journal-empty">{EMPTY_TEXT}</div>}
        {entries.map((e) => (
          <div className="sync-jrow" key={e.id} data-out={e.out}>
            <span className="sync-jdot" aria-hidden />
            <span className="sync-jtext">
              {e.text}
              {e.detail && <span className="sync-jdetail">{e.detail}</span>}
            </span>
            <span className="sync-jtime">{e.time}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
