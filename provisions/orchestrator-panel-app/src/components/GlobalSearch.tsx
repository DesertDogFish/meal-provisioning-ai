/* Глобальный поиск карточек в шапке: debounce 200 мс, отмена устаревших запросов,
   клавиатура (стрелки, Enter, Esc), подсветка совпадения и не больше 8 строк.
   Переход - в карточку (drawer) на доске с фильтром по её id. */
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  createSearchApi,
  isAbortError,
  matchParts,
  SEARCH_MAX_RESULTS,
  type CardSearchHit,
  type SearchApi,
} from '../api/search';
import { usePanel } from './panelStore';

export const SEARCH_DEBOUNCE_MS = 200;

const COLUMN_LABELS: Record<string, string> = {
  triage: 'Triage',
  todo: 'Todo',
  in_progress: 'In Progress',
  review: 'Review',
  testing: 'Testing',
  pre_release: 'Pre-release',
  done: 'Done',
  archive: 'Archive',
};

type SearchStatus = 'idle' | 'loading' | 'ready' | 'error';

interface SearchState {
  hits: CardSearchHit[];
  status: SearchStatus;
}

/** Поиск с дебаунсом и отменой: ответ устаревшего запроса не попадает в состояние. */
function useCardSearch(api: SearchApi, query: string, debounceMs: number): SearchState {
  const [hits, setHits] = useState<CardSearchHit[]>([]);
  const [status, setStatus] = useState<SearchStatus>('idle');

  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setHits([]);
      setStatus('idle');
      return;
    }
    const controller = new AbortController();
    setHits([]);
    setStatus('loading');
    const timer = window.setTimeout(() => {
      api.search({ query: text, signal: controller.signal }).then(
        (found) => {
          if (controller.signal.aborted) return;
          setHits(found.slice(0, SEARCH_MAX_RESULTS));
          setStatus('ready');
        },
        (error: unknown) => {
          if (controller.signal.aborted || isAbortError(error)) return;
          setHits([]);
          setStatus('error');
        },
      );
    }, debounceMs);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [api, query, debounceMs]);

  return { hits, status };
}

/* ---------- стили: в шапке нет своих CSS-классов, только токены ---------- */

/* Шапка - три равные колонки: поиск сжимается, чтобы не наезжать на табы. */
const wrapStyle: CSSProperties = { position: 'relative', flex: '0 1 200px', minWidth: 0 };

const listStyle: CSSProperties = {
  position: 'absolute',
  top: 'calc(100% + 6px)',
  left: 0,
  right: 0,
  zIndex: 100,
  minWidth: 280,
  padding: 4,
  border: '1px solid var(--border)',
  borderRadius: 'var(--r-card)',
  background: 'var(--surface)',
  boxShadow: 'var(--shadow-md)',
};

const hintStyle: CSSProperties = {
  margin: 0,
  padding: '8px 10px',
  color: 'var(--text-muted)',
  fontSize: 'var(--fs-small)',
  lineHeight: 'var(--lh-small)',
};

const markStyle: CSSProperties = {
  padding: '0 1px',
  borderRadius: 3,
  background: 'var(--accent-soft)',
  color: 'var(--accent-ink)',
};

function itemStyle(active: boolean): CSSProperties {
  return {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    width: '100%',
    padding: '6px 10px',
    border: 0,
    borderRadius: 'var(--r-chip)',
    background: active ? 'var(--surface-2)' : 'transparent',
    color: 'var(--text)',
    font: 'inherit',
    fontSize: 'var(--fs-small)',
    lineHeight: 'var(--lh-small)',
    textAlign: 'left',
    cursor: 'pointer',
  };
}

const metaStyle: CSSProperties = { color: 'var(--text-muted)', fontSize: 'var(--fs-micro)' };

function Highlight({ text, query }: { text: string; query: string }): ReactNode {
  const parts = matchParts(text, query);
  if (!parts.match) return text;
  return (
    <>
      {parts.before}
      <mark style={markStyle}>{parts.match}</mark>
      {parts.after}
    </>
  );
}

function optionId(listId: string, index: number): string {
  return listId + '-option-' + index;
}

export interface GlobalSearchProps {
  api?: SearchApi;
  debounceMs?: number;
}

const defaultApi = createSearchApi();

export function GlobalSearch({ api = defaultApi, debounceMs = SEARCH_DEBOUNCE_MS }: GlobalSearchProps) {
  const navigate = useNavigate();
  const { openCard, setSearch } = usePanel();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = 'global-search-' + useId().replace(/:/g, '');
  const { hits, status } = useCardSearch(api, query, debounceMs);
  const showList = open && query.trim().length > 0;

  useEffect(() => {
    setActive(0);
  }, [hits]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  function pick(hit: CardSearchHit): void {
    openCard(hit.cardId);
    setSearch(hit.cardId);
    navigate('/board');
    setQuery('');
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!showList || hits.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % hits.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (index - 1 + hits.length) % hits.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const hit = hits[active];
      if (hit) pick(hit);
    }
  }

  return (
    <div className="search" ref={wrapRef} style={wrapStyle}>
      <i className="i i-search" aria-hidden="true" />
      <input
        className="input"
        type="text"
        role="combobox"
        aria-label="Глобальный поиск карточек"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && hits[active] ? optionId(listId, active) : undefined}
        placeholder="Поиск: k-id или текст"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          if (query.trim()) setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {query ? (
        <button
          className="search-clear"
          type="button"
          aria-label="Очистить поиск"
          onClick={() => {
            setQuery('');
            setOpen(false);
          }}
        >
          <i className="i i-x" aria-hidden="true" />
        </button>
      ) : null}
      {showList ? (
        <div id={listId} role="listbox" aria-label="Результаты поиска" style={listStyle}>
          {status === 'error' ? <p style={hintStyle}>поиск недоступен</p> : null}
          {status === 'loading' && hits.length === 0 ? <p style={hintStyle}>поиск…</p> : null}
          {status === 'ready' && hits.length === 0 ? <p style={hintStyle}>ничего не найдено</p> : null}
          {hits.map((hit, index) => (
            <button
              key={hit.cardId}
              id={optionId(listId, index)}
              type="button"
              role="option"
              aria-selected={index === active}
              data-card-id={hit.cardId}
              onMouseEnter={() => setActive(index)}
              onClick={() => pick(hit)}
              style={itemStyle(index === active)}
            >
              <span>{<Highlight text={hit.matchType === 'id' ? hit.cardId : hit.title} query={query} />}</span>
              <span style={metaStyle}>
                {hit.matchType === 'id' ? 'id' : 'текст'} · {COLUMN_LABELS[hit.column] ?? hit.column}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
