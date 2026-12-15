/**
 * Debug-панель логов для dev: список записей, фильтр по уровню и тексту,
 * копирование всей выгрузки. Монтируется только в dev-сборке (вызов в
 * httpLogger), в прод-бандл не попадает.
 */

import type { Logger } from './logger';
import type { LogEntry, LogLevel } from './logTypes';

export interface DebugLogPanelOptions {
  logger: Logger;
  doc?: Document;
  /** Сколько строк держать в DOM (по умолчанию 100). */
  maxRows?: number;
}

export interface DebugLogPanelHandle {
  element: HTMLElement;
  refresh: () => void;
  destroy: () => void;
}

interface ActivePanel {
  element: HTMLElement;
  refresh: () => void;
  unsubscribe: () => void;
}

const PANEL_ATTR = 'data-log-panel';
const DEFAULT_MAX_ROWS = 100;
const LEVEL_COLORS: Record<LogLevel, string> = {
  debug: 'darkgray',
  info: 'lightblue',
  warn: 'orange',
  error: 'tomato',
};

let activePanel: ActivePanel | null = null;

function element<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  style?: Partial<CSSStyleDeclaration>,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (style) Object.assign(node.style, style);
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(doc: Document, label: string, onClick: () => void): HTMLButtonElement {
  const node = element(doc, 'button', {
    marginLeft: '6px',
    padding: '2px 8px',
    border: '1px solid rgba(255,255,255,0.35)',
    borderRadius: '4px',
    background: 'rgba(255,255,255,0.08)',
    color: 'white',
    cursor: 'pointer',
    font: 'inherit',
  }, label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

async function copyText(doc: Document, text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Ниже - резервный путь через выделение.
  }
  try {
    const area = element(doc, 'textarea', { position: 'fixed', opacity: '0' });
    area.value = text;
    doc.body.appendChild(area);
    area.select();
    const copied = typeof doc.execCommand === 'function' ? doc.execCommand('copy') : false;
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

function matches(entry: LogEntry, level: LogLevel | 'all', query: string): boolean {
  if (level !== 'all' && entry.level !== level) return false;
  if (!query) return true;
  const haystack = `${entry.message} ${JSON.stringify(entry.context)} ${entry.error?.message ?? ''}`.toLowerCase();
  return haystack.includes(query.toLowerCase());
}

export function installDebugLogPanel(options: DebugLogPanelOptions): DebugLogPanelHandle {
  const doc = options.doc ?? document;
  const maxRows = options.maxRows ?? DEFAULT_MAX_ROWS;

  activePanel?.unsubscribe();
  activePanel?.element.remove();
  activePanel = null;

  const container = element(doc, 'div', {
    position: 'fixed',
    right: '12px',
    bottom: '12px',
    zIndex: '99999',
    display: 'flex',
    flexDirection: 'column',
    width: '460px',
    maxWidth: 'calc(100vw - 24px)',
    maxHeight: '340px',
    background: 'rgba(15, 23, 42, 0.96)',
    color: 'white',
    border: '1px solid rgba(255,255,255,0.25)',
    borderRadius: '8px',
    font: '12px/1.4 monospace',
    boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
    overflow: 'hidden',
  });
  container.setAttribute(PANEL_ATTR, 'true');

  const header = element(doc, 'div', {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 8px',
    borderBottom: '1px solid rgba(255,255,255,0.2)',
    flexWrap: 'wrap',
  });
  header.appendChild(element(doc, 'strong', {}, 'Логи'));

  const levelSelect = element(doc, 'select', {
    background: 'rgba(255,255,255,0.08)',
    color: 'white',
    border: '1px solid rgba(255,255,255,0.35)',
    borderRadius: '4px',
    font: 'inherit',
  });
  for (const value of ['all', 'debug', 'info', 'warn', 'error']) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = value;
    option.style.color = 'black';
    levelSelect.appendChild(option);
  }

  const search = element(doc, 'input', {
    flex: '1',
    minWidth: '80px',
    padding: '2px 6px',
    borderRadius: '4px',
    border: '1px solid rgba(255,255,255,0.35)',
    background: 'rgba(255,255,255,0.08)',
    color: 'white',
    font: 'inherit',
  });
  search.placeholder = 'фильтр';

  const list = element(doc, 'div', {
    overflowY: 'auto',
    padding: '6px 8px',
    flex: '1',
    minHeight: '60px',
  });

  const refresh = (): void => {
    const level = levelSelect.value as LogLevel | 'all';
    const query = search.value.trim();
    const entries = options.logger.getEntries().filter((entry) => matches(entry, level, query)).slice(-maxRows);
    list.replaceChildren();
    if (entries.length === 0) {
      list.appendChild(element(doc, 'div', { color: 'gray' }, 'пусто'));
      return;
    }
    for (const entry of entries) {
      const row = element(doc, 'div', {
        color: LEVEL_COLORS[entry.level],
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        padding: '2px 0',
      });
      const time = entry.ts.slice(11, 19);
      const context = Object.keys(entry.context).length > 0 ? ` ${JSON.stringify(entry.context)}` : '';
      const error = entry.error ? ` | ${entry.error.name}: ${entry.error.message}` : '';
      row.textContent = `${time} ${entry.level.toUpperCase()} ${entry.message}${context}${error}`;
      row.dataset.level = entry.level;
      list.appendChild(row);
    }
    list.scrollTop = list.scrollHeight;
  };

  const copyButton = button(doc, 'Копировать', () => {
    void copyText(doc, options.logger.exportText()).then((ok) => {
      copyButton.textContent = ok ? 'Скопировано' : 'Не вышло';
    });
  });

  header.append(
    levelSelect,
    search,
    copyButton,
    button(doc, 'Очистить', () => {
      options.logger.clear();
      refresh();
    }),
  );

  container.append(header, list);

  const unsubscribe = options.logger.subscribe(refresh);
  levelSelect.addEventListener('change', refresh);
  search.addEventListener('input', refresh);
  doc.body.appendChild(container);
  refresh();

  activePanel = {
    element: container,
    refresh,
    unsubscribe,
  };

  return {
    element: container,
    refresh,
    destroy: () => {
      unsubscribe();
      container.remove();
      if (activePanel?.element === container) activePanel = null;
    },
  };
}
