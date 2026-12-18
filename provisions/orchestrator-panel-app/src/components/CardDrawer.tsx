/* D3 · drawer карточки поверх любого экрана: разметка S3 + переключение табов по data-state.
   Секция «Замеры» добавлена аддитивно: сырая разметка S3 не правится, таб и панель
   дописываются в неё при рендере, а содержимое панели рисует React через портал. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { RawScreen } from './RawScreen';
import { usePanel } from './panelStore';
import { useAsyncQuery } from '../api/hooks';
import { StateView } from '../api/StateView';
import { toToolError, type ToolError } from '../api/errors';
import { empty, errorState, loading, ready, type ScreenState } from '../api/screenState';
import {
  MEASURE_STAGE_LABELS,
  createMeasuresApi,
  formatMinutes,
  stagePercent,
  type Measure,
  type MeasuresApi,
} from '../api/measures';
import {
  CARD_EVENTS_PAGE_SIZE,
  createCardEventsApi,
  formatEventTime,
  mergeEvents,
  payloadBrief,
  type CardEventsApi,
} from '../api/cardEvents';
import type { JournalEvent } from '../api/journal';

const MEASURES_TAB = 'measures';

/* новые элементы этого среза: в макете владельца их ещё нет */
const MEASURES_CSS = `
[data-state="measures"] .pane-measures { display: block; }
[data-state="measures"] .drawer-tab[data-tab="measures"] { border-color: var(--accent); color: var(--text); font-weight: 500; }
.measures-anchor { display: contents; }
.card-measures { display: grid; gap: 12px; }
.card-measures-head { display: flex; align-items: center; gap: 8px; }
.card-measures-title { margin: 0; font-size: var(--fs-h2); line-height: var(--lh-h2); }
.card-measures-count { min-width: 20px; padding: 0 6px; border-radius: var(--r-pill); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); text-align: center; font-variant-numeric: tabular-nums; }
.card-measures-reload { margin-left: auto; }
.card-measures-list { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.card-measure { display: grid; gap: 8px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--r-card); background: var(--bg); }
.card-measure.is-open { border-color: var(--accent); }
.card-measure.is-empty { border-style: dashed; }
.card-measure-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.card-measure-agent { font-weight: 600; }
.card-measure-model { color: var(--text-muted); font-size: var(--fs-small); }
.card-measure-total { margin-left: auto; font-variant-numeric: tabular-nums; }
.card-measure-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: var(--r-chip); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
.card-measure-chip.is-open { background: var(--accent-soft); color: var(--accent-ink); }
.card-measure-chip.is-empty { background: var(--warning-soft); color: var(--warning-ink); }
.card-measure-stages { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.card-measure-stage { display: grid; grid-template-columns: 64px minmax(0, 1fr) 56px; align-items: center; gap: 8px; font-size: var(--fs-small); line-height: var(--lh-small); }
.card-measure-stage-name { color: var(--text-muted); }
.card-measure-bar { height: 8px; overflow: hidden; border-radius: var(--r-pill); background: var(--surface-2); }
.card-measure-fill { display: block; height: 100%; border-radius: inherit; background: var(--accent); }
.card-measure.is-open .card-measure-fill { background: var(--success); }
.card-measure.is-empty .card-measure-fill { background: var(--text-muted); }
.card-measure-stage-min { color: var(--text-muted); text-align: right; font-variant-numeric: tabular-nums; }
.card-measure-stage-empty { margin: 0; color: var(--text-muted); font-size: var(--fs-small); }
`;

/* Чип cardId в ленте события - общий для истории drawer и журнала: стили одни. */
export const EVENT_CARD_LINK_CSS = `
.event-card-link { display: inline-flex; align-items: center; min-height: 24px; padding: 0 6px; border: 0; border-radius: var(--r-chip); background: var(--surface-2); color: var(--accent-ink); font-family: var(--font-mono); font-size: var(--fs-small); line-height: var(--lh-small); font-weight: 500; white-space: nowrap; cursor: pointer; }
.event-card-link:hover { background: var(--accent-soft); }
.event-card-link:focus-visible { outline: none; box-shadow: var(--focus-ring); }
`;

/* новые элементы этого среза: в макете владельца их ещё нет */
const EVENTS_CSS = EVENT_CARD_LINK_CSS + `
.card-events { display: grid; gap: 12px; }
.card-events-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.card-events-title { margin: 0; font-size: var(--fs-h2); line-height: var(--lh-h2); }
.card-events-count { min-width: 20px; padding: 0 6px; border-radius: var(--r-pill); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); text-align: center; font-variant-numeric: tabular-nums; }
.card-events-filter { margin-left: auto; }
.card-events .timeline { margin: 0; padding: 0; }
.card-event-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; margin-right: 8px; border-radius: var(--r-chip); background: var(--surface-2); color: var(--text-muted); font-size: var(--fs-micro); line-height: var(--lh-micro); font-weight: 600; }
.card-event-payload { color: var(--text-muted); overflow-wrap: anywhere; }
.card-events-more { display: flex; align-items: center; gap: 8px; }
.card-events-cursor { color: var(--text-dim); font-size: var(--fs-micro); font-variant-numeric: tabular-nums; }
.card-events-error { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border: 1px solid var(--danger); border-radius: var(--r-card); color: var(--danger); font-size: var(--fs-small); line-height: var(--lh-small); }
`;

function cardTransform(cardId: string, title: string) {
  return (html: string): string => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('.drawer-id').forEach((el) => { el.textContent = cardId; });
    const heading = doc.querySelector('.drawer-title');
    if (heading) heading.textContent = title;

    const tabs = doc.querySelector('.drawer-tabs');
    if (tabs && !tabs.querySelector('[data-tab="' + MEASURES_TAB + '"]')) {
      const tab = doc.createElement('a');
      tab.className = 'drawer-tab';
      tab.setAttribute('data-tab', MEASURES_TAB);
      tab.setAttribute('href', '?state=' + MEASURES_TAB);
      tab.textContent = 'Замеры';
      tabs.append(tab);
    }
    const body = doc.querySelector('.drawer-body');
    if (body && !body.querySelector('[data-measures-host]')) {
      const pane = doc.createElement('section');
      pane.className = 'drawer-pane pane-measures';
      const host = doc.createElement('div');
      host.setAttribute('data-measures-host', '');
      pane.append(host);
      body.append(pane);
    }
    /* Таб «История» уже есть в макете: его заглушку-таймлайн заменяем хостом живой ленты. */
    const history = doc.querySelector('.pane-history');
    if (history && !history.querySelector('[data-history-host]')) {
      const host = doc.createElement('div');
      host.setAttribute('data-history-host', '');
      history.replaceChildren(host);
    }
    return doc.body.innerHTML;
  };
}

function MeasureCard({ measure }: { measure: Measure }) {
  const className = 'card-measure' + (measure.open ? ' is-open' : '') + (measure.empty ? ' is-empty' : '');
  return (
    <li className={className}>
      <div className="card-measure-head">
        <span className="card-measure-agent">{measure.agent}</span>
        {measure.model ? <span className="card-measure-model">{measure.model}</span> : null}
        <span className="card-measure-total">{formatMinutes(measure.totalMin)} мин</span>
        {measure.open ? <span className="card-measure-chip is-open">идёт</span> : null}
        {measure.empty ? <span className="card-measure-chip is-empty">пустой (не в калибровке)</span> : null}
      </div>
      {measure.stages.length ? (
        <ul className="card-measure-stages" aria-label={'Этапы замера ' + measure.agent}>
          {measure.stages.map((stage) => (
            <li className="card-measure-stage" key={stage.name} data-stage={stage.name}>
              <span className="card-measure-stage-name">{MEASURE_STAGE_LABELS[stage.name]}</span>
              <span
                className="card-measure-bar"
                role="img"
                aria-label={MEASURE_STAGE_LABELS[stage.name] + ': ' + formatMinutes(stage.min) + ' мин'}
              >
                <span className="card-measure-fill" style={{ width: stagePercent(measure.stages, stage) + '%' }} />
              </span>
              <span className="card-measure-stage-min">{formatMinutes(stage.min)} мин</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card-measure-stage-empty">Этапы не записаны.</p>
      )}
    </li>
  );
}

export interface MeasuresSectionProps {
  cardId: string;
  /** Слой данных: по умолчанию мок-транспорт; тест подменяет. */
  api?: MeasuresApi;
}

/** Секция «Замеры»: список замеров карточки с этапами, пустыми и идущими. */
export function MeasuresSection({ cardId, api }: MeasuresSectionProps) {
  const client = useMemo<MeasuresApi>(() => api ?? createMeasuresApi(), [api]);
  const { state, reload } = useAsyncQuery<Measure[]>(
    () => client.list(cardId),
    [client, cardId],
    { emptyWhen: (measures) => measures.length === 0 },
  );
  const count = state.status === 'ready' ? state.data.length : state.status === 'empty' ? 0 : '…';

  return (
    <section className="card-measures" aria-label="Замеры">
      <div className="card-measures-head">
        <h2 className="card-measures-title">Замеры</h2>
        <span className="card-measures-count">{count}</span>
        <button className="btn btn-secondary btn-sm card-measures-reload" type="button" onClick={reload}>
          <i className="i i-refresh" aria-hidden="true" />Обновить
        </button>
      </div>
      <StateView
        state={state}
        onRetry={reload}
        skeleton="list"
        empty={{ title: 'Замеров нет', text: 'По карточке ещё не было замеров - секция заполнится после первой итерации.' }}
      >
        {(measures) => (
          <ul className="card-measures-list" aria-label="Список замеров">
            {measures.map((measure, index) => (
              <MeasureCard key={measure.agent + ':' + measure.totalMin + ':' + index} measure={measure} />
            ))}
          </ul>
        )}
      </StateView>
    </section>
  );
}

const ALL_KINDS = 'all';

const EVENT_ICONS: Record<string, string> = {
  card_created: 'i-plus',
  card_updated: 'i-arrow-right',
  column_enter: 'i-arrow-right',
  column_leave: 'i-arrow-left',
  status_change: 'i-clock',
  flow_transition: 'i-arrow-right',
  comment_added: 'i-message',
  comment_ack: 'i-check',
  measure: 'i-clock',
  ci: 'i-check',
  commit: 'i-commit',
  push: 'i-upload',
};

function eventIcon(kind: string): string {
  return EVENT_ICONS[kind] ?? 'i-clock';
}

function unionKinds(current: readonly string[], next: readonly string[]): string[] {
  return [...new Set([...current, ...next])].sort();
}

export type OpenEventCard = (cardId: string, trigger: HTMLElement) => void;

/** Чип, открывший drawer: при закрытии фокус возвращается ему. */
let drawerTrigger: HTMLElement | null = null;

function returnDrawerFocus() {
  const trigger = drawerTrigger;
  drawerTrigger = null;
  if (trigger?.isConnected) trigger.focus();
}

export interface EventCardLinkProps {
  cardId: string;
  /** Открыть карточку: лента решает, drawer это или адрес. */
  onOpen: OpenEventCard;
}

/** Чип cardId в ленте события: кнопка (Tab/Enter), клик открывает карточку. */
export function EventCardLink({ cardId, onOpen }: EventCardLinkProps) {
  return (
    <button
      type="button"
      className="event-card-link"
      title={'Открыть карточку ' + cardId}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(cardId, event.currentTarget);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
      }}
    >
      {cardId}
    </button>
  );
}

/**
 * Открыть карточку из ленты события: drawer, если карточка есть на доске,
 * иначе адрес /card/:id - маршрут покажет сообщение и вернёт на доску.
 * Запоминает чип для возврата фокуса по Esc.
 */
export function useEventCardOpen(): OpenEventCard {
  const { state, openCard } = usePanel();
  const navigate = useNavigate();
  return useCallback((cardId, trigger) => {
    drawerTrigger = trigger;
    if (state.cards.some((card) => card.id === cardId)) openCard(cardId);
    else navigate('/card/' + cardId);
  }, [state.cards, openCard, navigate]);
}

function EventRow({ event, onOpenCard }: { event: JournalEvent; onOpenCard?: OpenEventCard }) {
  return (
    <li className="timeline-item" data-kind={event.type} data-event-id={event.id}>
      <span className="timeline-icon" aria-hidden="true"><i className={'i ' + eventIcon(event.type)} /></span>
      <div className="timeline-body">
        <p className="timeline-text">
          <span className="card-event-chip" data-kind={event.type}>{event.type}</span>
          {event.cardId && onOpenCard ? <EventCardLink cardId={event.cardId} onOpen={onOpenCard} /> : null}
          <span className="card-event-payload">{payloadBrief(event.payload)}</span>
        </p>
        <span className="timeline-time">
          <time dateTime={event.ts}>{formatEventTime(event.ts)}</time>
          {' · '}{event.actor}
        </span>
      </div>
    </li>
  );
}

interface FeedState {
  status: 'loading' | 'ready' | 'empty' | 'error';
  events: JournalEvent[];
  cursor: number | null;
  hasMore: boolean;
  error: ToolError | null;
  loadingMore: boolean;
  moreError: ToolError | null;
}

const INITIAL_FEED: FeedState = {
  status: 'loading',
  events: [],
  cursor: null,
  hasMore: false,
  error: null,
  loadingMore: false,
  moreError: null,
};

export interface CardEventsSectionProps {
  cardId: string;
  /** Слой данных: по умолчанию мок-транспорт; тест подменяет. */
  api?: CardEventsApi;
  /** Размер страницы log_tail; по умолчанию CARD_EVENTS_PAGE_SIZE. */
  pageSize?: number;
  /** Открыть карточку из ленты; без него чип cardId не рисуется (лента без перехода). */
  onOpenCard?: OpenEventCard;
}

/** Секция «История»: лента событий карточки с фильтром и добором по курсору. */
export function CardEventsSection({ cardId, api, pageSize = CARD_EVENTS_PAGE_SIZE, onOpenCard }: CardEventsSectionProps) {
  const client = useMemo<CardEventsApi>(() => api ?? createCardEventsApi(), [api]);
  const [feed, setFeed] = useState<FeedState>(INITIAL_FEED);
  const [kind, setKind] = useState(ALL_KINDS);
  const [kinds, setKinds] = useState<string[]>([]);
  const request = useRef(0);

  const load = useCallback(async (kindFilter: string) => {
    const token = ++request.current;
    setFeed(INITIAL_FEED);
    try {
      const page = await client.list(cardId, {
        limit: pageSize,
        ...(kindFilter === ALL_KINDS ? {} : { kind: kindFilter }),
      });
      if (token !== request.current) return;
      setKinds((prev) => unionKinds(prev, page.events.map((event) => event.type)));
      setFeed({
        status: page.events.length ? 'ready' : 'empty',
        events: mergeEvents([], page.events),
        cursor: page.cursor,
        hasMore: page.hasMore,
        error: null,
        loadingMore: false,
        moreError: null,
      });
    } catch (error) {
      if (token !== request.current) return;
      setFeed({ ...INITIAL_FEED, status: 'error', error: toToolError(error) });
    }
  }, [client, cardId, pageSize]);

  useEffect(() => {
    setKind(ALL_KINDS);
    setKinds([]);
    void load(ALL_KINDS);
    return () => { request.current += 1; };
  }, [load]);

  const loadMore = useCallback(async () => {
    const since = feed.cursor;
    if (since === null || feed.loadingMore) return;
    const token = request.current;
    setFeed((prev) => ({ ...prev, loadingMore: true, moreError: null }));
    try {
      const page = await client.list(cardId, {
        since,
        limit: pageSize,
        ...(kind === ALL_KINDS ? {} : { kind }),
      });
      if (token !== request.current) return;
      setKinds((prev) => unionKinds(prev, page.events.map((event) => event.type)));
      setFeed((prev) => ({
        ...prev,
        events: mergeEvents(prev.events, page.events),
        cursor: page.cursor ?? prev.cursor,
        hasMore: page.hasMore,
        loadingMore: false,
      }));
    } catch (error) {
      if (token !== request.current) return;
      setFeed((prev) => ({ ...prev, loadingMore: false, moreError: toToolError(error) }));
    }
  }, [client, cardId, kind, pageSize, feed.cursor, feed.loadingMore]);

  const state: ScreenState<JournalEvent[]> =
    feed.status === 'loading' ? loading()
      : feed.status === 'error' ? errorState(feed.error ?? new Error('История не загрузилась'))
        : feed.status === 'empty' ? empty(kind === ALL_KINDS ? 'событий нет' : 'событий типа «' + kind + '» нет')
          : ready(feed.events);

  const kindOptions = useMemo(() => {
    const list = new Set(kinds);
    if (kind !== ALL_KINDS) list.add(kind);
    return [...list].sort();
  }, [kinds, kind]);

  const showAll = () => {
    setKind(ALL_KINDS);
    void load(ALL_KINDS);
  };

  return (
    <section className="card-events" aria-label="История карточки">
      <div className="card-events-head">
        <h2 className="card-events-title">История</h2>
        <span className="card-events-count">{feed.events.length}</span>
        <div className="card-events-filter">
          <select
            className="select"
            aria-label="Фильтр по типу события"
            value={kind}
            onChange={(event) => {
              const next = event.target.value;
              setKind(next);
              void load(next);
            }}
          >
            <option value={ALL_KINDS}>Все типы</option>
            {kindOptions.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>
        <button className="btn btn-secondary btn-sm" type="button" onClick={() => void load(kind)}>
          <i className="i i-refresh" aria-hidden="true" />Обновить
        </button>
      </div>
      <StateView
        state={state}
        onRetry={() => void load(kind)}
        skeleton="list"
        empty={{
          title: 'Событий нет',
          text: kind === ALL_KINDS ? 'По карточке ещё не было событий.' : 'Событий типа «' + kind + '» нет.',
          action: kind === ALL_KINDS ? undefined : (
            <button className="btn btn-secondary btn-sm" type="button" onClick={showAll}>Показать все</button>
          ),
        }}
      >
        {(events) => (
          <>
            {feed.moreError ? (
              <div className="card-events-error" role="alert">
                <span>Не удалось загрузить ещё: {feed.moreError.message}</span>
                <button className="btn btn-secondary btn-sm" type="button" onClick={() => void loadMore()}>Повторить</button>
              </div>
            ) : null}
            <ol className="timeline" aria-label="Лента событий">
              {events.map((event) => <EventRow key={event.id} event={event} onOpenCard={onOpenCard} />)}
            </ol>
            <div className="card-events-more">
              <button
                className="btn btn-ghost btn-sm"
                type="button"
                onClick={() => void loadMore()}
                disabled={!feed.hasMore || feed.loadingMore}
              >
                {feed.loadingMore ? 'Загружаю…' : feed.hasMore ? 'Показать ещё' : 'Это все события'}
              </button>
              {feed.cursor === null ? null : <span className="card-events-cursor">курсор {feed.cursor}</span>}
            </div>
          </>
        )}
      </StateView>
    </section>
  );
}

export interface CardDrawerProps {
  measuresApi?: MeasuresApi;
  eventsApi?: CardEventsApi;
}

export function CardDrawer({ measuresApi, eventsApi }: CardDrawerProps = {}) {
  const { state, closeCard } = usePanel();
  const openEventCard = useEventCardOpen();
  const card = state.cards.find((c) => c.id === state.drawerCardId);
  const cardId = card?.id ?? '';
  const cardTitle = card?.title ?? '';
  const transform = useMemo(() => cardTransform(cardId, cardTitle), [cardId, cardTitle]);
  const measuresClient = useMemo<MeasuresApi>(() => measuresApi ?? createMeasuresApi(), [measuresApi]);
  const eventsClient = useMemo<CardEventsApi>(() => eventsApi ?? createCardEventsApi(), [eventsApi]);
  const anchorRef = useRef<HTMLDivElement>(null);
  const [measuresHost, setMeasuresHost] = useState<HTMLElement | null>(null);
  const [historyHost, setHistoryHost] = useState<HTMLElement | null>(null);

  /** Закрыть drawer и вернуть фокус чипу, который его открыл. */
  const close = useCallback(() => {
    closeCard();
    returnDrawerFocus();
  }, [closeCard]);

  useEffect(() => {
    const root = anchorRef.current;
    setMeasuresHost(root?.querySelector<HTMLElement>('[data-measures-host]') ?? null);
    setHistoryHost(root?.querySelector<HTMLElement>('[data-history-host]') ?? null);
  }, [cardId, transform]);

  /* Фокус уходит в открытый drawer: сырая разметка не фокусируется сама. */
  useEffect(() => {
    if (!cardId) return;
    const drawer = anchorRef.current?.querySelector<HTMLElement>('.drawer');
    if (!drawer) return;
    drawer.tabIndex = -1;
    drawer.focus();
  }, [cardId]);

  useEffect(() => {
    if (!cardId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [cardId, close]);

  if (!card) return null;

  return (
    <>
      <div className="backdrop" aria-hidden="true" onClick={close} />
      <div className="measures-anchor" ref={anchorRef}>
        <RawScreen
          screenKey="03-card-drawer"
          state="description"
          className="drawer-host"
          transform={transform}
          interceptHref={(href) => {
            if (href.startsWith('/02-board')) {
              close();
              return true;
            }
            return false;
          }}
        />
      </div>
      {measuresHost ? createPortal(<MeasuresSection cardId={cardId} api={measuresClient} />, measuresHost) : null}
      {historyHost ? createPortal(<CardEventsSection cardId={cardId} api={eventsClient} onOpenCard={openEventCard} />, historyHost) : null}
      <style>{MEASURES_CSS}</style>
      <style>{EVENTS_CSS}</style>
    </>
  );
}
