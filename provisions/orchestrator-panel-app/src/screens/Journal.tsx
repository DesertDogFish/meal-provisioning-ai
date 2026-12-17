/* D4 · S5 Журнал: лента событий с фильтрами, live-паузой и подгрузкой старых по курсору. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { RawStyle } from '../components/RawStyle';
import { usePanel } from '../components/panelStore';

export type JournalKind = 'transition' | 'measure' | 'commit' | 'ci' | 'comment' | 'create';

export interface JournalEvent {
  id: number;
  kind: JournalKind;
  text: string;
  cardId: string;
  actor: string;
  agent: string;
  /** ISO без зоны: локальное время панели */
  at: string;
}

export interface JournalKindInfo {
  id: JournalKind;
  label: string;
  icon: string;
  tone: string;
}

export const JOURNAL_KINDS: JournalKindInfo[] = [
  { id: 'transition', label: 'Переход', icon: 'i-arrow-right', tone: 'is-accent' },
  { id: 'measure', label: 'Замер', icon: 'i-clock', tone: '' },
  { id: 'commit', label: 'Коммит', icon: 'i-commit', tone: 'is-accent' },
  { id: 'ci', label: 'CI', icon: 'i-check', tone: 'is-success' },
  { id: 'comment', label: 'Комментарий', icon: 'i-message', tone: 'is-warning' },
  { id: 'create', label: 'Создание', icon: 'i-plus', tone: 'is-accent' },
];

const KIND_BY_ID = Object.fromEntries(JOURNAL_KINDS.map((kind) => [kind.id, kind])) as Record<JournalKind, JournalKindInfo>;

export const JOURNAL_TODAY = '2026-12-18';

export const DEFAULT_EVENTS: JournalEvent[] = [
  { id: 108, kind: 'ci', text: 'CI: прогон #4821 зелёный', cardId: 'k4687', actor: 'система', agent: 'ci', at: '2026-12-18T14:32:00' },
  { id: 107, kind: 'commit', text: 'Коммит a1f3c2e — «store: card.moved»', cardId: 'k4687', actor: 'агент', agent: 'coder-1m', at: '2026-12-18T14:28:00' },
  { id: 106, kind: 'transition', text: 'Переход Todo → In Progress', cardId: 'k4687', actor: 'агент', agent: 'coder-1m', at: '2026-12-18T14:12:00' },
  { id: 105, kind: 'measure', text: 'Замер t_code — 22 мин', cardId: 'k4687', actor: 'lead', agent: 'lead', at: '2026-12-18T13:55:00' },
  { id: 104, kind: 'comment', text: 'Комментарий: «В Review не мержим до зелёного CI»', cardId: 'k4687', actor: 'lead', agent: 'lead', at: '2026-12-18T13:40:00' },
  { id: 103, kind: 'create', text: 'Карточка создана из эпика k4618', cardId: 'k4687', actor: 'lead', agent: 'lead', at: '2026-12-18T13:32:00' },
  { id: 102, kind: 'ci', text: 'CI на ПР #4819 красный: 2 упавших теста', cardId: 'k4657', actor: 'система', agent: 'ci', at: '2026-12-18T12:04:00' },
  { id: 101, kind: 'transition', text: 'Переход In Progress → Review', cardId: 'k4694', actor: 'агент', agent: 'coder-3o', at: '2026-12-18T11:50:00' },
  { id: 100, kind: 'transition', text: 'Переход Review → Done', cardId: 'k4690', actor: 'lead', agent: 'lead', at: '2026-12-17T18:20:00' },
  { id: 99, kind: 'commit', text: 'Коммит 7d0c9a1 — «test fixtures»', cardId: 'k4694', actor: 'агент', agent: 'coder-3o', at: '2026-12-17T17:05:00' },
  { id: 98, kind: 'transition', text: 'Переход Triage → Todo', cardId: 'k4691', actor: 'lead', agent: 'lead', at: '2026-12-17T15:48:00' },
  { id: 97, kind: 'measure', text: 'Замер t_review — 3 мин', cardId: 'k4694', actor: 'lead', agent: 'lead', at: '2026-12-17T11:15:00' },
  { id: 96, kind: 'comment', text: 'Комментарий: «нужен отчёт с числами»', cardId: 'k4691', actor: 'lead', agent: 'lead', at: '2026-12-16T19:02:00' },
  { id: 95, kind: 'ci', text: 'CI: прогон #4802 зелёный', cardId: 'k4700', actor: 'система', agent: 'ci', at: '2026-12-16T16:44:00' },
];

/** Новые события live-ленты: приходят по одному, как их отдал бы log_tail. */
export const DEFAULT_INCOMING: JournalEvent[] = [
  { id: 109, kind: 'transition', text: 'Переход Review → Done', cardId: 'k4694', actor: 'агент', agent: 'coder-3o', at: '2026-12-18T14:40:00' },
  { id: 110, kind: 'measure', text: 'Замер t_review — 4 мин', cardId: 'k4694', actor: 'lead', agent: 'lead', at: '2026-12-18T14:41:00' },
  { id: 111, kind: 'ci', text: 'CI на ПР #4822 красный: 1 упавший тест', cardId: 'k4657', actor: 'система', agent: 'ci', at: '2026-12-18T14:42:00' },
];

export type PeriodDays = 1 | 2 | 7 | 30;

export interface JournalFilters {
  kind: JournalKind | 'all';
  card: string;
  agent: string;
  period: PeriodDays;
  search: string;
}

export const EMPTY_FILTERS: JournalFilters = { kind: 'all', card: 'all', agent: 'all', period: 2, search: '' };

function dayKey(at: string): string {
  return at.slice(0, 10);
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

function dayLabel(day: string, today: string): string {
  const date = new Date(day + 'T00:00:00Z');
  const now = new Date(today + 'T00:00:00Z');
  const diff = Math.round((now.getTime() - date.getTime()) / 86_400_000);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  return date.getUTCDate() + ' ' + MONTHS[date.getUTCMonth()];
}

function timeLabel(at: string): string {
  return at.slice(11, 16);
}

/** Фильтр ленты: тип, карточка, агент, период и поиск - один чистый шаг. */
export function filterEvents(events: readonly JournalEvent[], filters: JournalFilters, today = JOURNAL_TODAY): JournalEvent[] {
  const cutoff = Date.parse(today + 'T23:59:59') - filters.period * 86_400_000;
  const query = filters.search.trim().toLowerCase();
  return events.filter((event) => {
    if (filters.kind !== 'all' && event.kind !== filters.kind) return false;
    if (filters.card !== 'all' && event.cardId !== filters.card) return false;
    if (filters.agent !== 'all' && event.agent !== filters.agent) return false;
    if (Date.parse(event.at) < cutoff) return false;
    if (query && !(event.text + ' ' + event.cardId + ' ' + event.agent + ' ' + event.actor).toLowerCase().includes(query)) return false;
    return true;
  });
}

/** Группировка по дням: дни от новых к старым, внутри дня события по времени вниз. */
export function groupByDay(events: readonly JournalEvent[]): { day: string; events: JournalEvent[] }[] {
  const groups = new Map<string, JournalEvent[]>();
  for (const event of [...events].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id)) {
    const key = dayKey(event.at);
    const list = groups.get(key) ?? [];
    list.push(event);
    groups.set(key, list);
  }
  return [...groups.entries()].map(([day, list]) => ({ day, events: list }));
}

export interface JournalProps {
  events?: JournalEvent[];
  incoming?: JournalEvent[];
  today?: string;
  pageSize?: number;
  liveIntervalMs?: number;
}

export function Journal({ events = DEFAULT_EVENTS, incoming = DEFAULT_INCOMING, today = JOURNAL_TODAY, pageSize = 10, liveIntervalMs = 4000 }: JournalProps) {
  const { openCard } = usePanel();
  const [filters, setFilters] = useState<JournalFilters>(EMPTY_FILTERS);
  const [feed, setFeed] = useState<JournalEvent[]>(() => [...events].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id));
  const [pending, setPending] = useState<JournalEvent[]>([]);
  const [live, setLive] = useState(true);
  const [olderPages, setOlderPages] = useState(0);
  const incomingRef = useRef(incoming);
  incomingRef.current = incoming;
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!incoming.length) return;
    let index = 0;
    const timer = window.setInterval(() => {
      const next = incomingRef.current[index % incomingRef.current.length];
      index += 1;
      if (!next) return;
      if (live) setFeed((prev) => [next, ...prev]);
      else setPending((prev) => [next, ...prev]);
    }, liveIntervalMs);
    return () => window.clearInterval(timer);
  }, [incoming, live, liveIntervalMs]);

  const cardOptions = useMemo(() => [...new Set(feed.map((event) => event.cardId))].sort(), [feed]);
  const agentOptions = useMemo(() => [...new Set(feed.map((event) => event.agent))].sort(), [feed]);

  const filtered = useMemo(() => filterEvents(feed, filters, today), [feed, filters, today]);
  const groups = useMemo(() => groupByDay(filtered.slice(0, pageSize * (olderPages + 1))), [filtered, pageSize, olderPages]);
  const shownCount = Math.min(filtered.length, pageSize * (olderPages + 1));
  const cursor = filtered[shownCount - 1]?.id ?? null;

  function patch<K extends keyof JournalFilters>(key: K, value: JournalFilters[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setOlderPages(0);
  }

  function loadOlder() {
    if (shownCount >= filtered.length) return;
    setOlderPages((value) => value + 1);
  }

  function onScroll() {
    const element = scrollRef.current;
    if (element && element.scrollTop <= 8) loadOlder();
  }

  function flushPending() {
    setFeed((prev) => [...pending, ...prev]);
    setPending([]);
  }

  function toggleLive() {
    if (!live) flushPending();
    setLive((value) => !value);
  }

  const hasFilters = filters.kind !== 'all' || filters.card !== 'all' || filters.agent !== 'all' || filters.search !== '' || filters.period !== 2;

  return (
    <>
      <RawStyle screenKey="05-journal" />
      <section className="surface-panel journal" aria-label="Журнал событий оркестратора">
        <div className="journal-filters">
          <div className="field">
            <label className="field-label" htmlFor="j-type">Тип события</label>
            <div className="select-wrap">
              <select className="select" id="j-type" value={filters.kind} onChange={(event) => patch('kind', event.target.value as JournalFilters['kind'])}>
                <option value="all">Все типы</option>
                {JOURNAL_KINDS.map((kind) => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
              </select>
              <i className="i i-chev-down" aria-hidden="true" />
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="j-card">Карточка</label>
            <div className="select-wrap">
              <select className="select" id="j-card" value={filters.card} onChange={(event) => patch('card', event.target.value)}>
                <option value="all">Все карточки</option>
                {cardOptions.map((card) => <option key={card} value={card}>{card}</option>)}
              </select>
              <i className="i i-chev-down" aria-hidden="true" />
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="j-agent">Агент</label>
            <div className="select-wrap">
              <select className="select" id="j-agent" value={filters.agent} onChange={(event) => patch('agent', event.target.value)}>
                <option value="all">Все агенты</option>
                {agentOptions.map((agent) => <option key={agent} value={agent}>{agent}</option>)}
              </select>
              <i className="i i-chev-down" aria-hidden="true" />
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="j-period">Период</label>
            <div className="select-wrap">
              <select className="select" id="j-period" value={String(filters.period)} onChange={(event) => patch('period', Number(event.target.value) as PeriodDays)}>
                <option value="1">Сегодня</option>
                <option value="2">За 2 дня</option>
                <option value="7">7 дней</option>
                <option value="30">30 дней</option>
              </select>
              <i className="i i-chev-down" aria-hidden="true" />
            </div>
          </div>

          <div className="field field-search">
            <label className="field-label" htmlFor="j-search">Поиск</label>
            <div className="search">
              <i className="i i-search" aria-hidden="true" />
              <input className="input" type="search" id="j-search" placeholder="Поиск по id, тексту, агенту…" value={filters.search} onChange={(event) => patch('search', event.target.value)} />
              {filters.search ? (
                <button className="search-clear" type="button" aria-label="Очистить поиск" onClick={() => patch('search', '')}>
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
          {groups.length ? (
            <>
              {groups.map((group) => (
                <div key={group.day}>
                  <div className="day-head">
                    <h2>{dayLabel(group.day, today)}</h2>
                    <span>{group.events.length} событий</span>
                  </div>
                  <ol className="journal-list">
                    {group.events.map((event) => {
                      const kind = KIND_BY_ID[event.kind];
                      return (
                        <li className="j-row" key={event.id}>
                          <span className={'j-icon ' + kind.tone} aria-hidden="true"><i className={'i ' + kind.icon} /></span>
                          <p className="j-text">{event.text}</p>
                          <a className="j-card" href="/board" onClick={(click) => { click.preventDefault(); openCard(event.cardId); }}>
                            {event.cardId}
                          </a>
                          <span className="j-actor">{event.actor}</span>
                          <span className="j-agent">{event.agent}</span>
                          <time className="j-time" dateTime={event.at}>{timeLabel(event.at)}</time>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
              <div className="feed-more">
                <button className="btn btn-ghost btn-sm" type="button" onClick={loadOlder} disabled={shownCount >= filtered.length}>
                  {shownCount >= filtered.length ? 'Старых событий нет' : 'Загрузить старые'}
                </button>
                <span className="feed-count">Показано {shownCount} из {filtered.length}{cursor === null ? '' : ' · курсор ' + cursor}</span>
              </div>
            </>
          ) : (
            <div className="empty-found">
              <p className="feed-hint">Событий нет - измени фильтры или период.</p>
              {hasFilters ? (
                <button className="btn btn-secondary btn-sm" type="button" onClick={() => setFilters(EMPTY_FILTERS)}>Сбросить фильтры</button>
              ) : null}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
