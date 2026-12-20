// @vitest-environment happy-dom
/* k5148 · глобальный поиск в шапке: поиск по id и тексту, клавиатура, пусто,
   тихая ошибка, debounce 200 мс и отмена устаревшего запроса. */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlobalSearch } from './GlobalSearch';
import { PanelProvider, usePanel } from './panelStore';
import {
  createMockSearchTransport,
  createSearchApi,
  type CardSearchArgs,
  type SearchToolTransport,
} from '../api/search';
import { ToolError } from '../api/errors';
import type { ToolEnvelope } from '../api/toolContract';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function mount(ui: ReactElement) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(ui));
  return host;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  host = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function key(element: Element, name: string) {
  act(() => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  });
}

/** Прокрутить дебаунс и микрозадачи внутри act. */
async function tick(ms = 200) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function input(): HTMLInputElement {
  return document.querySelector('input[role="combobox"]') as HTMLInputElement;
}

function options(): HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>('[role="option"]')];
}

function listboxText(): string {
  return document.querySelector('[role="listbox"]')?.textContent ?? '';
}

function probe(): string {
  return document.querySelector('[data-probe]')?.textContent ?? '';
}

function Probe() {
  const location = useLocation();
  const { state } = usePanel();
  return <output data-probe>{location.pathname + '|' + state.search + '|' + (state.drawerCardId ?? '-')}</output>;
}

function renderSearch(api = createSearchApi()) {
  return mount(
    <PanelProvider>
      <MemoryRouter initialEntries={['/agents']}>
        <GlobalSearch api={api} />
        <Probe />
      </MemoryRouter>
    </PanelProvider>,
  );
}

/* ---------- транспорт с ручным разрешением ответов ---------- */

interface PendingCall {
  query: string;
  resolve: (envelope: ToolEnvelope) => void;
}

function deferredTransport(): { pending: PendingCall[]; transport: SearchToolTransport } {
  const pending: PendingCall[] = [];
  const transport = {
    call: (_name: string, args: { query: string }) =>
      new Promise<ToolEnvelope>((resolve) => {
        pending.push({ query: args.query, resolve });
      }),
  };
  return { pending, transport: transport as unknown as SearchToolTransport };
}

function hitEnvelope(cardId: string): ToolEnvelope {
  return { ok: true, cards: [{ cardId, title: cardId, column: 'todo', matchType: 'id' }] };
}

async function resolveCall(call: PendingCall, envelope: ToolEnvelope) {
  await act(async () => {
    call.resolve(envelope);
    await vi.advanceTimersByTimeAsync(0);
  });
}

describe('глобальный поиск: id и текст', () => {
  it('точный k-id даёт одну строку с подсветкой, префикс - только совпавшие id', async () => {
    renderSearch();
    type(input(), 'k4702');
    await tick();
    expect(options().map((node) => node.dataset.cardId)).toEqual(['k4702']);
    expect(options()[0].querySelector('mark')?.textContent).toBe('k4702');
    expect(options()[0].textContent).toContain('id · Triage');

    type(input(), 'k47');
    await tick();
    const ids = options().map((node) => node.dataset.cardId ?? '');
    expect(ids.length).toBeGreaterThan(1);
    expect(ids.every((id) => id.startsWith('k47'))).toBe(true);
    expect(ids[0]).toBe('k4702');
  });

  it('по тексту заголовка находит совпадения и подсвечивает их', async () => {
    renderSearch();
    type(input(), 'поиск');
    await tick();
    const ids = options().map((node) => node.dataset.cardId).sort();
    expect(ids).toEqual(['k4596', 'k4603', 'k4702']);
    expect(options().every((node) => node.textContent?.includes('текст ·'))).toBe(true);
    expect(options().map((node) => node.querySelector('mark')?.textContent)).toEqual(['Поиск', 'Поиск', 'Поиск']);
  });

  it('выдаёт не больше 8 строк', async () => {
    renderSearch();
    type(input(), 'k4');
    await tick();
    expect(options()).toHaveLength(8);
  });
});

describe('глобальный поиск: клавиатура', () => {
  it('↓↑ двигают выбор, Enter открывает карточку на доске с фильтром, Esc закрывает', async () => {
    renderSearch();
    type(input(), 'поиск');
    await tick();
    const ids = options().map((node) => node.dataset.cardId);
    expect(ids).toHaveLength(3);

    key(input(), 'ArrowDown');
    key(input(), 'ArrowDown');
    expect(options()[2].getAttribute('aria-selected')).toBe('true');
    key(input(), 'ArrowUp');
    expect(options()[1].getAttribute('aria-selected')).toBe('true');

    key(input(), 'Enter');
    expect(probe()).toBe('/board|' + ids[1] + '|' + ids[1]);
    expect(document.querySelector('[role="listbox"]')).toBeNull();

    type(input(), 'k4');
    await tick();
    expect(document.querySelector('[role="listbox"]')).not.toBeNull();
    key(input(), 'Escape');
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });
});

describe('глобальный поиск: пусто и ошибка', () => {
  it('пустая выдача показывает «ничего не найдено»', async () => {
    renderSearch();
    type(input(), 'zzz');
    await tick();
    expect(options()).toHaveLength(0);
    expect(listboxText()).toContain('ничего не найдено');
  });

  it('ошибка тихо живёт в списке: без падения и без результатов', async () => {
    const transport = createMockSearchTransport();
    transport.failNext('card_search', new ToolError({ code: 'server', message: 'HTTP 500' }));
    renderSearch(createSearchApi(transport));

    type(input(), 'k4');
    await tick();
    expect(options()).toHaveLength(0);
    expect(listboxText()).toContain('поиск недоступен');
    expect(input().value).toBe('k4');
  });
});

describe('глобальный поиск: debounce и отмена', () => {
  it('быстрый ввод даёт один вызов через 200 мс после последнего символа', async () => {
    const transport = createMockSearchTransport();
    renderSearch(createSearchApi(transport));

    type(input(), 'k5');
    await tick(100);
    type(input(), 'k51');
    await tick(199);
    expect(transport.calls()).toHaveLength(0);
    await tick(1);
    expect(transport.calls().map((call) => (call.args as CardSearchArgs).query)).toEqual(['k51']);
  });

  it('устаревший ответ не перетирает результат нового запроса', async () => {
    const { pending, transport } = deferredTransport();
    renderSearch(createSearchApi(transport));

    type(input(), 'k51');
    await tick();
    type(input(), 'k5148');
    await tick();
    expect(pending.map((call) => call.query)).toEqual(['k51', 'k5148']);

    await resolveCall(pending[0], hitEnvelope('k5100'));
    expect(options()).toHaveLength(0);

    await resolveCall(pending[1], hitEnvelope('k5148'));
    expect(options().map((node) => node.dataset.cardId)).toEqual(['k5148']);
  });
});
