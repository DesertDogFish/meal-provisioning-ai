/* D4 · S5 Журнал: лента событий с фильтрами в query-параметрах, live-паузой
   и подгрузкой старых по курсору. Данные и правила - в src/api/journal:
   мок-транспорт по умолчанию, настоящий log_tail подключается заменой аргумента.
   Сырые экраны владельца не переписываются: экран добавляет свои элементы поверх
   стилей 05-journal. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RawStyle } from '../components/RawStyle';
import { usePanel } from '../components/panelStore';
import {
  ALL,
  EMPTY_JOURNAL_FILTERS,
  createJournalApi,
  filterJournalEvents,
  filtersFromQuery,
  filtersToQuery,
  hasJournalFilters,
  localDayKey,
  pageByCursor,
  sortNewestFirst,
  type JournalApi,
  type JournalEvent,
  type JournalFilters,
} from '../api/journal';
import { useAsyncQuery } from '../api/hooks';
import { dataOf } from '../api/screenState';
import { StateView } from '../api/StateView';
import type { JsonObject } from '../api/types';

export interface JournalTypeInfo {
  id: string;
  label: string;
  icon: string;
  tone: string;
}

/** Известные типы событий: иконка и подпись. Неизвестный тип показывается как есть. */
export const JOURNAL_TYPES: JournalTypeInfo[] = [
  { id: 'transition', label: 'Переход', icon: 'i-arrow-right', tone: 'is-accent' },
  { id: 'measure', label: 'Замер', icon: 'i-clock', tone: '' },
  { id: 'commit', label: 'Коммит', icon: 'i-commit', tone: 'is-accent' },
  { id: 'ci', label: 'CI', icon: 'i-check', tone: 'is-success' },
  { id: 'comment', label: 'Комментарий', icon: 'i-message', tone: 'is-warning' },
  { id: 'create', label: 'Создание', icon: 'i-plus', tone: 'is-accent' },
];

const FALLBACK_TYPE = { label: 'Событие', icon: 'i-arrow-right', tone: '' };

export function typeInfo(type: string): JournalTypeInfo {
  return JOURNAL_TYPES.find((info) => info.id === type) ?? { id: type, ...FALLBACK_TYPE, label: type };
}

/** Текст строки: человеческое сообщение из payload, иначе тип и поля payload. */
export function eventTitle(event: JournalEvent): string {
  const text = event.payload.text ?? event.payload.message;
  if (typeof text === 'string' && text.trim()) return text;
  const info = typeInfo(event.type);
  const details = Object.entries(event.payload)
    .map(([key, value]) => key + ': ' + (typeof value === 'string' ? value : JSON.stringify(value)))
    .join(', ');
  return details ? info.label + ' · ' + details : info.label;
}

function dayKey(ts: string): string {
  return ts.slice(0, 10);
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

export function dayLabel(day: string, today: string): string {
  const date = new Date(day + 'T00:00:00Z');
  const now = new Date(today + 'T00:00:00Z');
  const diff = Math.round((now.getTime() - date.getTime()) / 86_400_000);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  return date.getUTCDate() + ' ' + MONTHS[date.getUTCMonth()];
}

function timeLabel(ts: string): string {
  return ts.slice(11, 16);
}

/** Группировка по дням: дни от новых к старым, внутри дня события по времени вниз. */
export function groupByDay(events: readonly JournalEvent[]): { day: string; events: JournalEvent[] }[] {
  const groups = new Map<string, JournalEvent[]>();
  for (const event of sortNewestFirst(events)) {
    const key = dayKey(event.ts);
    const list = groups.get(key) ?? [];
    list.push(event);
    groups.set(key, list);
  }
  return [...groups.entries()].map(([day, list]) => ({ day, events: list }));
}

/** Payload в читаемом виде: JSON с отступами, пустой объект - честные скобки. */
export function prettyPayload(payload: JsonObject): string {
  return Object.keys(payload).length ? JSON.stringify(payload, null, 2) : '{}';
}

/* новые элементы этого среза: у макета владельца их ещё нет */
const JOURNAL_CSS = `
.j-types-field { flex: 1 1 320px; width: auto; }
.j-types { flex-wrap: wrap; }
.j-types-empty { color: var(--text-muted); font-size: var(--fs-small); }
.j-row { cursor: pointer; }
.j-row:focus-visible { outline: none; box-shadow: var(--focus-ring); }
.j-row.is-selected { background: var(--accent-soft); }
.j-card-none { color: var(--text-dim); }
.journal-drawer { width: 480px; }
.j-meta { display: grid; gap: 6px; margin: 0 0 14px; }
.j-meta div { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
.j-meta dt { color: var(--text-muted); }
.j-meta dd { margin: 0; overflow-wrap: anywhere; }
.j-payload-title { margin: 0 0 6px; font-size: var(--fs-small); }
.j-payload { margin: 0; max-height: 50vh; padding: 10px 12px; overflow: auto; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); font-family: var(--font-mono); font-size: var(--fs-mono); line-height: var(--lh-mono); white-space: pre-wrap; word-break: break-word; }
`;

export interface JournalProps {
  api?: JournalApi;
  /** Новые события live-ленты: приходят по одному, как их отдал бы log_tail. */
  incoming?: JournalEvent[];
  pageSize?: number;
  liveIntervalMs?: number;
  /** Сегодняшний день панели для подписей «Сегодня/Вчера». */
  today?: string;
}

export function Journal({ api, incoming = [], pageSize = 10, liveIntervalMs = 4000, today = localDayKey() }: JournalProps) {
  const { openCard } = usePanel();
  const client = useMemo<JournalApi>(() => api ?? createJournalApi(), [api]);
  const { state, reload } = useAsyncQuery(() => client.loadEvents(), [client], {
    emptyWhen: (events) => events.length === 0,
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => filtersFromQuery(searchParams), [searchParams]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [selected, setSelected] = useState<JournalEvent | null>(null);
  const [live, setLive] = useState(true);
  const [liveEvents, setLiveEvents] = useState<JournalEvent[]>([]);
  const [pending, setPending] = useState<JournalEvent[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const incomingRef = useRef(incoming);
  incomingRef.current = incoming;
  const liveRef = useRef(live);
  liveRef.current = live;

  // адрес - источник правды фильтров: их смена начинает ленту с первой страницы
  useEffect(() => {
    setCursor(null);
  }, [searchParams]);

  useEffect(() => {
    if (!incoming.length) return;
    let index = 0;
    const timer = window.setInterval(() => {
      const next = incomingRef.current[index % incomingRef.current.length];
      index += 1;
      if (!next) return;
      if (liveRef.current) setLiveEvents((prev) => [next, ...prev]);
      else setPending((prev) => [next, ...prev]);
    }, liveIntervalMs);
    return () => window.clearInterval(timer);
  }, [incoming, liveIntervalMs]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelected(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selected]);

  const loaded = dataOf(state) ?? [];
  const events = useMemo(() => sortNewestFirst([...liveEvents, ...loaded]), [liveEvents, loaded]);

  const typeOptions = useMemo(() => {
    const present = new Set(events.map((event) => event.type));
    const known = JOURNAL_TYPES.map((info) => info.id).filter((id) => present.has(id));
    const rest = [...present].filter((id) => !known.includes(id)).sort();
    const selectedTypes = filters.types.filter((id) => !present.has(id));
    return [...known, ...rest, ...selectedTypes];
  }, [events, filters.types]);

  const actorOptions = useMemo(() => {
    const options = new Set(events.map((event) => event.actor));
    if (filters.actor !== ALL) options.add(filters.actor);
    return [...options].sort();
  }, [events, filters.actor]);

  const cardOptions = useMemo(() => {
    const options = new Set(events.map((event) => event.cardId).filter((id): id is string => id !== null));
    if (filters.card !== ALL) options.add(filters.card);
    return [...options].sort();
  }, [events, filters.card]);

  const filtered = useMemo(() => filterJournalEvents(events, filters), [events, filters]);
  const page = useMemo(() => pageByCursor(filtered, cursor, pageSize), [filtered, cursor, pageSize]);
  const groups = useMemo(() => groupByDay(page.events), [page.events]);
  const shownCursor = page.events[page.events.length - 1]?.id ?? null;
  const hasFilters = hasJournalFilters(filters);

  function applyFilters(next: JournalFilters) {
    setSearchParams(filtersToQuery(next), { replace: true });
  }

  function patchFilter<K extends keyof JournalFilters>(key: K, value: JournalFilters[K]) {
    applyFilters({ ...filters, [key]: value });
  }

  function toggleType(type: string) {
    patchFilter('types', filters.types.includes(type) ? filters.types.filter((item) => item !== type) : [...filters.types, type]);
  }

  function flushPending() {
    setLiveEvents((prev) => [...pending, ...prev]);
    setPending([]);
  }

  function toggleLive() {
    if (!live) flushPending();
    setLive((value) => !value);
  }

  function loadOlder() {
    if (page.nextCursor !== null) setCursor(page.nextCursor);
  }

  function onScroll() {
    const element = scrollRef.current;
    if (element && element.scrollTop <= 8 && page.nextCursor !== null) setCursor(page.nextCursor);
  }

  return (
    <>
      <RawStyle screenKey="05-journal" />
      <style>{JOURNAL_CSS}</style>
      <section className="surface-panel journal" aria-label="Журнал событий оркестратора">
        <div className="journal-filters">
          <div className="field j-types-field">
            <span className="field-label">Типы событий</span>
            <div className="seg j-types" role="group" aria-label="Типы событий">
              {typeOptions.length === 0 ? <span className="j-types-empty">нет событий</span> : null}
              {typeOptions.map((type) => {
                const info = typeInfo(type);
                const on = filters.types.includes(type);
                return (
                  <button key={type} type="button" className={on ? 'is-active' : undefined} aria-pressed={on} onClick={() => toggleType(type)}>
                    {info.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="j-card">Карточка</label>
            <div className="select-wrap">
              <select className="select" id="j-card" value={filters.card} onChange={(event) => patchFilter('card', event.target.value)}>
                <option value={ALL}>Все карточки</option>
                {cardOptions.map((card) => <option key={card} value={card}>{card}</option>)}
              </select>
              <i className="i i-chev-down" aria-hidden="true" />
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="j-actor">Актор</label>
            <div className="select-wrap">
              <select className="select" id="j-actor" value={filters.actor} onChange={(event) => patchFilter('actor', event.target.value)}>
                <option value={ALL}>Все акторы</option>
                {actorOptions.map((actor) => <option key={actor} value={actor}>{actor}</option>)}
              </select>
              <i className="i i-chev-down" aria-hidden="true" />
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="j-from">С даты</label>
            <input className="input" type="date" id="j-from" value={filters.from} onChange={(event) => patchFilter('from', event.target.value)} />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="j-to">По дату</label>
            <input className="input" type="date" id="j-to" value={filters.to} onChange={(event) => patchFilter('to', event.target.value)} />
          </div>

          <div className="field field-search">
            <label className="field-label" htmlFor="j-search">Поиск</label>
            <div className="search">
              <i className="i i-search" aria-hidden="true" />
              <input className="input" type="search" id="j-search" placeholder="Поиск по типу, актору, тексту…" value={filters.search} onChange={(event) => patchFilter('search', event.target.value)} />
              {filters.search ? (
                <button className="search-clear" type="button" aria-label="Очистить поиск" onClick={() => patchFilter('search', '')}>
                  <i className="i i-x" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className={'journal-live' + (live ? '' : ' is-paused')} aria-label="Живая лента">
          <span className="live-status">
            <span className="live-dot" aria-hidden="true" style={live ? undefined : { background: 'var(--warning)' }} />
            {live ? 'live' : 'пауза'}
          </span>
          <button className="btn btn-secondary btn-sm" type="button" aria-pressed={!live} onClick={toggleLive}>
            <i className={'i ' + (live ? 'i-pause' : 'i-play')} aria-hidden="true" />
            {live ? 'Пауза' : 'Продолжить'}
          </button>
          {pending.length ? (
            <button className="btn btn-ghost btn-sm j-new" type="button" onClick={flushPending}>
              +{pending.length} новых
            </button>
          ) : null}
        </div>

        <div className="journal-scroll" aria-label="Лента событий" ref={scrollRef} onScroll={onScroll} data-testid="journal-scroll">
          <StateView
            state={state}
            onRetry={reload}
            skeleton="list"
            empty={{ title: 'Журнал пуст', text: 'Плагин ещё не записал ни одного события.' }}
          >
            {() =>
              filtered.length ? (
                <>
                  {groups.map((group) => (
                    <div key={group.day}>
                      <div className="day-head">
                        <h2>{dayLabel(group.day, today)}</h2>
                        <span>{group.events.length} событий</span>
                      </div>
                      <ol className="journal-list">
                        {group.events.map((event) => {
                          const info = typeInfo(event.type);
                          const cardId = event.cardId;
                          return (
                            <li
                              className={'j-row' + (selected?.id === event.id ? ' is-selected' : '')}
                              key={event.id}
                              tabIndex={0}
                              aria-label={'Событие ' + event.id}
                              onClick={() => setSelected(event)}
                              onKeyDown={(keyEvent) => {
                                if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                                  keyEvent.preventDefault();
                                  setSelected(event);
                                }
                              }}
                            >
                              <span className={'j-icon ' + info.tone} aria-hidden="true"><i className={'i ' + info.icon} /></span>
                              <p className="j-text">{eventTitle(event)}</p>
                              {cardId ? (
                                <a
                                  className="j-card"
                                  href="/board"
                                  onClick={(click) => {
                                    click.preventDefault();
                                    click.stopPropagation();
                                    openCard(cardId);
                                  }}
                                >
                                  {cardId}
                                </a>
                              ) : (
                                <span className="j-card j-card-none">-</span>
                              )}
                              <span className="j-actor">{event.actor}</span>
                              <span className="j-agent">{info.label}{event.arm === null ? '' : ' · arm ' + event.arm}</span>
                              <time className="j-time" dateTime={event.ts}>{timeLabel(event.ts)}</time>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  ))}
                  <div className="feed-more">
                    <button className="btn btn-ghost btn-sm" type="button" onClick={loadOlder} disabled={page.nextCursor === null}>
                      {page.nextCursor === null ? 'Старых событий нет' : 'Показать ещё'}
                    </button>
                    <span className="feed-count">Показано {page.events.length} из {page.total}{shownCursor === null ? '' : ' · курсор ' + shownCursor}</span>
                  </div>
                </>
              ) : (
                <div className="empty-found">
                  <p className="feed-hint">Нет событий по фильтру.</p>
                  {hasFilters ? (
                    <button className="btn btn-secondary btn-sm" type="button" onClick={() => applyFilters(EMPTY_JOURNAL_FILTERS)}>
                      Сбросить фильтры
                    </button>
                  ) : null}
                </div>
              )
            }
          </StateView>
        </div>
      </section>

      {selected ? (
        <>
          <div className="backdrop" aria-hidden="true" onClick={() => setSelected(null)} />
          <aside className="drawer journal-drawer" role="dialog" aria-modal="true" aria-label={'Событие ' + selected.id}>
            <div className="drawer-head">
              <button className="btn-icon drawer-close" type="button" aria-label="Закрыть" onClick={() => setSelected(null)} autoFocus>
                <i className="i i-x" aria-hidden="true" />
              </button>
              <div className="drawer-top">
                <span className="drawer-id">#{selected.id}</span>
                <span className="j-agent">{typeInfo(selected.type).label}</span>
              </div>
              <h2 className="drawer-title">{eventTitle(selected)}</h2>
            </div>
            <div className="drawer-body">
              <dl className="j-meta">
                <div><dt>Время</dt><dd>{selected.ts}</dd></div>
                <div><dt>Тип</dt><dd>{selected.type}</dd></div>
                <div><dt>Актор</dt><dd>{selected.actor}</dd></div>
                <div><dt>Карточка</dt><dd>{selected.cardId ?? '-'}</dd></div>
                <div><dt>Arm</dt><dd>{selected.arm === null ? '-' : selected.arm}</dd></div>
              </dl>
              <h3 className="j-payload-title">Payload</h3>
              <pre className="j-payload">{prettyPayload(selected.payload)}</pre>
            </div>
          </aside>
        </>
      ) : null}
    </>
  );
}
