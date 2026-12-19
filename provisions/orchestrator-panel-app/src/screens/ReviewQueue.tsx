/* Очередь Review: карточки колонки Review с классификацией review-drain
   (готово / ждёт итерации / ждёт ревью / без кода), фильтром, поиском, сортировкой
   и командой закрытия. Данные идут через ReviewQueueApi (src/api/reviewQueue):
   мок-бэкенд по умолчанию, настоящий транспорт подключается заменой аргумента.
   Сырые экраны владельца не переписываются: экран добавляет свои элементы поверх
   стилей 04-metrics. */
import { useEffect, useMemo, useState } from 'react';
import { RawStyle } from '../components/RawStyle';
import {
  REVIEW_KLASSES,
  REVIEW_KLASS_LABELS,
  REVIEW_KLASS_ORDER,
  closeCommand,
  createReviewQueueApi,
  needText,
  whyText,
  type ReviewKlass,
  type ReviewQueueApi,
  type ReviewQueueCard,
  type ReviewQueuePage,
  type ReviewQueueSummary,
} from '../api/reviewQueue';
import { useAsyncQuery } from '../api/hooks';
import { StateView } from '../api/StateView';

export type ReviewSort = 'klass-asc' | 'klass-desc' | 'card';

export const REVIEW_SORT_LABELS: Record<ReviewSort, string> = {
  'klass-asc': 'класс: готовые сверху',
  'klass-desc': 'класс: без кода сверху',
  card: 'номер карточки',
};

/** Подпись под KPI: что означает число в каждом классе. */
const KLASS_FOOT: Record<ReviewKlass, string> = {
  READY: 'можно закрыть',
  WAIT_ITER: 'нет строки итерации',
  WAIT_REVIEW: 'нужен approve',
  NO_CODE: 'нет коммита в origin/dev',
};

/* новые элементы этого среза: у макета владельца их ещё нет */
const REVIEW_CSS = `
.review-kpi { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.review-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.review-toolbar .seg { flex-wrap: wrap; }
.review-search { flex: 1 1 220px; min-width: 220px; }
.review-sort { display: inline-flex; align-items: center; gap: 6px; color: var(--text-muted); font-size: var(--fs-small); line-height: var(--lh-small); }
.review-sort select { height: 30px; padding: 0 8px; border: 1px solid var(--border); border-radius: var(--r-chip); background: var(--surface); color: var(--text); font: inherit; }
.review-count { color: var(--text-muted); font-variant-numeric: tabular-nums; }
.review-scroll { max-height: 420px; }
.review-table { width: 100%; border-collapse: collapse; font-size: var(--fs-small); line-height: var(--lh-small); }
.review-table th { position: sticky; top: 0; z-index: 1; padding: 7px 10px; border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text-muted); font-weight: 500; text-align: left; white-space: nowrap; }
.review-table td { padding: 7px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
.review-table tbody tr:last-child td { border-bottom: 0; }
.review-table tbody tr:hover { background: var(--surface-2); }
.review-card-link { display: flex; align-items: center; gap: 8px; width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.review-card-link:focus-visible { outline: none; border-radius: var(--r-chip); box-shadow: var(--focus-ring); }
.review-card-link:hover .review-card-title { text-decoration: underline; }
.review-card-id { color: var(--accent-ink); font-weight: 600; white-space: nowrap; }
.review-card-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.review-klass { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; white-space: nowrap; }
.review-klass.is-ready { background: var(--success-soft); color: var(--success-ink); }
.review-klass.is-wait_iter { background: var(--warning-soft); color: var(--warning-ink); }
.review-klass.is-wait_review { background: var(--accent-soft); color: var(--accent-ink); }
.review-klass.is-no_code { background: var(--danger-soft); color: var(--danger-ink); }
.review-why { color: var(--text-muted); }
.review-filter-empty { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 16px 0; }
.review-command { margin-top: 10px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
.review-command-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; font-size: var(--fs-small); font-weight: 600; }
.review-command-text { margin: 0 0 6px; padding: 8px 10px; overflow-x: auto; border-radius: var(--r-chip); background: var(--surface-2); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); white-space: pre-wrap; word-break: break-word; }
.review-drawer { width: 480px; }
.review-gates { display: grid; gap: 6px; margin: 0 0 14px; padding: 0; list-style: none; }
.review-gate { display: flex; align-items: center; gap: 8px; }
.review-gate.is-ok { color: var(--success-ink); }
.review-gate.is-missing { color: var(--danger-ink); }
.review-gate-label { min-width: 96px; color: var(--text); font-weight: 500; }
.review-drawer-row { margin: 0 0 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
`;

/* ---------- чистые правила экрана ---------- */

function klassIndex(klass: ReviewKlass): number {
  return REVIEW_KLASS_ORDER.indexOf(klass);
}

/** Сортировка: по классу (в обе стороны) или по номеру карточки; ничьи - по номеру. */
export function sortReviewCards(cards: readonly ReviewQueueCard[], sort: ReviewSort): ReviewQueueCard[] {
  const byCard = (a: ReviewQueueCard, b: ReviewQueueCard) => a.cardId.localeCompare(b.cardId, 'en', { numeric: true });
  const list = [...cards];
  if (sort === 'card') return list.sort(byCard);
  const sign = sort === 'klass-asc' ? 1 : -1;
  return list.sort((a, b) => sign * (klassIndex(a.klass) - klassIndex(b.klass)) || byCard(a, b));
}

/** Поиск: id карточки или название, без регистра и краевых пробелов. */
export function matchesReviewQuery(card: ReviewQueueCard, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return card.cardId.toLowerCase().includes(needle) || card.title.toLowerCase().includes(needle);
}

/** Число класса в сводке - одно правило для KPI и фильтра. */
export function summaryCount(summary: ReviewQueueSummary, klass: ReviewKlass): number {
  if (klass === 'READY') return summary.ready;
  if (klass === 'WAIT_ITER') return summary.waitIter;
  if (klass === 'WAIT_REVIEW') return summary.waitReview;
  return summary.noCode;
}

/** Копирование в буфер: честный отказ, если API нет или он запрещён. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* ниже - честный отказ: пользователь скопирует команду вручную */
  }
  return false;
}

/* ---------- части экрана ---------- */

function KlassChip({ klass }: { klass: ReviewKlass }) {
  return <span className={'review-klass is-' + klass.toLowerCase()}>{REVIEW_KLASS_LABELS[klass]}</span>;
}

function ReviewKpi({ summary }: { summary: ReviewQueueSummary }) {
  return (
    <div className="kpi-grid review-kpi" role="group" aria-label="Сводка очереди Review">
      {REVIEW_KLASS_ORDER.map((klass) => (
        <article className="kpi" key={klass}>
          <span className="kpi-label">{REVIEW_KLASS_LABELS[klass]}</span>
          <span className="kpi-value">{summaryCount(summary, klass)}</span>
          <span className="kpi-foot">{KLASS_FOOT[klass]}</span>
        </article>
      ))}
    </div>
  );
}

function ReviewTable({ cards, onOpen }: { cards: ReviewQueueCard[]; onOpen: (card: ReviewQueueCard) => void }) {
  return (
    <div className="table-scroll review-scroll">
      <table className="review-table" aria-label="Очередь Review">
        <thead>
          <tr>
            <th scope="col">карточка</th>
            <th scope="col">почему</th>
            <th scope="col">что нужно</th>
          </tr>
        </thead>
        <tbody>
          {cards.map((card) => (
            <tr key={card.cardId}>
              <td>
                <button className="review-card-link" type="button" onClick={() => onOpen(card)}>
                  <span className="review-card-id mono">{card.cardId}</span>
                  <span className="review-card-title">{card.title || 'Без названия'}</span>
                  <KlassChip klass={card.klass} />
                </button>
              </td>
              <td className="review-why">{whyText(card)}</td>
              <td>{needText(card)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CommandBlock({ command, title = 'Команда закрытия' }: { command: string; title?: string }) {
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);

  const copy = async () => {
    setCopied((await copyText(command)) ? 'ok' : 'fail');
  };

  return (
    <div className="review-command">
      <div className="review-command-head">
        <span>{title}</span>
        <button className="btn btn-secondary btn-sm" type="button" onClick={copy}>
          <i className="i i-copy" aria-hidden="true" />
          {copied === 'ok' ? 'Скопировано' : 'Скопировать'}
        </button>
      </div>
      <pre className="review-command-text">{command}</pre>
      {copied === 'fail' ? (
        <p className="field-hint" role="alert">Не удалось скопировать - выдели команду вручную.</p>
      ) : null}
      <p className="field-hint">Панель карточки не закрывает: команду выполняет оркестратор.</p>
    </div>
  );
}

const GATES: { key: 'hasCommit' | 'hasApprove' | 'hasIteration' | 'hasComment'; label: string; yes: string; no: string }[] = [
  { key: 'hasCommit', label: 'код', yes: 'коммит в origin/dev', no: 'нет коммита в origin/dev' },
  { key: 'hasApprove', label: 'ревью', yes: 'approve или waiver', no: 'нет approve' },
  { key: 'hasIteration', label: 'итерация', yes: 'строка в metrics-log', no: 'нет строки итерации' },
  { key: 'hasComment', label: 'комментарий', yes: 'доказательство есть', no: 'нет комментария-доказательства' },
];

function ReviewDrawer({ card, onClose }: { card: ReviewQueueCard; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div className="backdrop" aria-hidden="true" onClick={onClose} />
      <aside className="drawer review-drawer" role="dialog" aria-modal="true" aria-label={'Карточка ' + card.cardId}>
        <div className="drawer-head">
          <button className="btn-icon drawer-close" type="button" aria-label="Закрыть" onClick={onClose} autoFocus>
            <i className="i i-x" aria-hidden="true" />
          </button>
          <div className="drawer-top">
            <span className="drawer-id">{card.cardId}</span>
            <KlassChip klass={card.klass} />
          </div>
          <h2 className="drawer-title">{card.title || 'Без названия'}</h2>
        </div>
        <div className="drawer-body">
          <ul className="review-gates" aria-label="Гейты карточки">
            {GATES.map((gate) => {
              const done = card[gate.key];
              return (
                <li className={'review-gate ' + (done ? 'is-ok' : 'is-missing')} key={gate.key}>
                  <i className={'i ' + (done ? 'i-check' : 'i-x')} aria-hidden="true" />
                  <span className="review-gate-label">{gate.label}</span>
                  <span>{done ? gate.yes : gate.no}</span>
                </li>
              );
            })}
          </ul>
          <p className="review-drawer-row"><strong>Почему:</strong> {whyText(card)}</p>
          <p className="review-drawer-row"><strong>Что нужно:</strong> {needText(card)}</p>
          {card.klass === 'READY' ? (
            <CommandBlock command={closeCommand(card.cardId)} />
          ) : (
            <p className="field-hint">Карточку закроет оркестратор: пока гейты не пройдены, команды нет.</p>
          )}
        </div>
      </aside>
    </>
  );
}

/* ---------- экран ---------- */

export interface ReviewQueueProps {
  api?: ReviewQueueApi;
}

export function ReviewQueue({ api }: ReviewQueueProps = {}) {
  const client = useMemo<ReviewQueueApi>(() => api ?? createReviewQueueApi(), [api]);
  const { state, reload } = useAsyncQuery<ReviewQueuePage>(
    () => client.list(),
    [client],
    { emptyWhen: (page) => page.cards.length === 0 },
  );
  const [klass, setKlass] = useState<ReviewKlass | 'all'>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ReviewSort>('klass-asc');
  const [selected, setSelected] = useState<ReviewQueueCard | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);

  const countLabel = state.status === 'ready'
    ? state.data.cards.length + ' карточек'
    : state.status === 'empty' ? '0 карточек' : '…';

  return (
    <>
      <section className="surface-panel" aria-label="Очередь Review">
        <RawStyle screenKey="04-metrics" />
        <style>{REVIEW_CSS}</style>
        <div className="dash">
          <div className="dash-head">
            <div>
              <h1>Очередь Review</h1>
              <p className="dash-sub">разгрузка Review по review-drain · {countLabel}</p>
            </div>
            <button className="btn btn-secondary btn-sm" type="button" onClick={reload}>
              <i className="i i-refresh" aria-hidden="true" />Обновить
            </button>
          </div>

          <StateView
            state={state}
            onRetry={reload}
            skeleton="table"
            empty={{ title: 'Очередь Review пуста', text: 'В Review нет карточек - закрывать нечего.' }}
          >
            {(page) => {
              const visible = sortReviewCards(
                page.cards
                  .filter((card) => klass === 'all' || card.klass === klass)
                  .filter((card) => matchesReviewQuery(card, query)),
                sort,
              );
              const readyCommands = page.cards.filter((card) => card.klass === 'READY').map((card) => closeCommand(card.cardId));
              const resetFilters = () => {
                setKlass('all');
                setQuery('');
              };

              return (
                <>
                  <ReviewKpi summary={page.summary} />

                  <div className="review-toolbar">
                    <div className="seg review-filter" role="group" aria-label="Фильтр по классу">
                      <button
                        type="button"
                        className={klass === 'all' ? 'is-active' : undefined}
                        aria-pressed={klass === 'all'}
                        onClick={() => setKlass('all')}
                      >
                        все <span className="review-count">{page.cards.length}</span>
                      </button>
                      {REVIEW_KLASSES.map((value) => (
                        <button
                          key={value}
                          type="button"
                          className={klass === value ? 'is-active' : undefined}
                          aria-pressed={klass === value}
                          onClick={() => setKlass(value)}
                        >
                          {REVIEW_KLASS_LABELS[value]} <span className="review-count">{summaryCount(page.summary, value)}</span>
                        </button>
                      ))}
                    </div>

                    <div className="search review-search">
                      <i className="i i-search" aria-hidden="true" />
                      <input
                        className="input"
                        type="search"
                        placeholder="Поиск: k-номер или название"
                        aria-label="Поиск по карточкам"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                      />
                      {query ? (
                        <button className="search-clear" type="button" aria-label="Очистить поиск" onClick={() => setQuery('')}>
                          <i className="i i-x" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>

                    <label className="review-sort">
                      Сортировка
                      <select
                        value={sort}
                        aria-label="Сортировка"
                        onChange={(event) => setSort(event.target.value as ReviewSort)}
                      >
                        {(Object.keys(REVIEW_SORT_LABELS) as ReviewSort[]).map((value) => (
                          <option key={value} value={value}>{REVIEW_SORT_LABELS[value]}</option>
                        ))}
                      </select>
                    </label>

                    {readyCommands.length ? (
                      <button
                        className="btn btn-primary btn-sm"
                        type="button"
                        aria-expanded={commandOpen}
                        onClick={() => setCommandOpen((open) => !open)}
                      >
                        <i className="i i-copy" aria-hidden="true" />Команда закрытия
                      </button>
                    ) : null}
                  </div>

                  {commandOpen && readyCommands.length ? (
                    <CommandBlock command={readyCommands.join('\n')} title={'Команда закрытия · ' + readyCommands.length} />
                  ) : null}

                  {visible.length ? (
                    <ReviewTable cards={visible} onOpen={setSelected} />
                  ) : (
                    <div className="review-filter-empty" role="status">
                      <p className="feed-hint">
                        Ничего не найдено{klass === 'all' ? '' : ': класс «' + REVIEW_KLASS_LABELS[klass] + '»'}
                        {query.trim() ? ', запрос «' + query.trim() + '»' : ''}.
                      </p>
                      <button className="btn btn-secondary btn-sm" type="button" onClick={resetFilters}>Сбросить фильтр</button>
                    </div>
                  )}
                </>
              );
            }}
          </StateView>
        </div>
      </section>

      {selected ? <ReviewDrawer key={selected.cardId} card={selected} onClose={() => setSelected(null)} /> : null}
    </>
  );
}
