// @vitest-environment happy-dom
/* k4889 · доска D3: 8 колонок из мока, валидация DnD, фильтры и поиск.
   Рендер - через react/react-dom самого приложения (у корневого репозитория своя копия React,
   поэтому @testing-library/react даёт два React и падает на хуках). Поведение, не снимки DOM. */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { BoardView } from '../BoardView';
import { Toasts } from '../Toasts';
import { PanelProvider, moveProblem, usePanel, type PanelState } from '../panelStore';
import { INITIAL_CARDS, type ColumnId } from '../panelData';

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

afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  host = null;
  document.body.innerHTML = '';
});

function click(element: Element) {
  act(() => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function cardsIn(column: ColumnId): string[] {
  const section = document.querySelector('section.column[data-col="' + column + '"]');
  return [...(section?.querySelectorAll('a.task-card') ?? [])].map(
    (node) => node.getAttribute('aria-label')?.split(':')[0] ?? '',
  );
}

function MoveHarness({ cardId, to }: { cardId: string; to: ColumnId }) {
  const { move } = usePanel();
  return (
    <button type="button" data-move onClick={() => move(cardId, to)}>
      move {cardId} to {to}
    </button>
  );
}

function renderBoard(extra?: ReactElement) {
  return mount(
    <PanelProvider>
      <MemoryRouter>
        <BoardView />
        <Toasts />
        {extra}
      </MemoryRouter>
    </PanelProvider>,
  );
}

describe('доска: рендер из мока', () => {
  it('8 колонок с заголовками и счётчиками карточек', () => {
    renderBoard();
    const columns = [...document.querySelectorAll('section.column')];
    expect(columns.map((node) => node.getAttribute('data-col'))).toEqual([
      'triage', 'todo', 'inprogress', 'review', 'testing', 'prerelease', 'done', 'archive',
    ]);
    const counts = columns.map((node) => node.querySelector('.count-chip')?.textContent);
    expect(counts).toEqual(['5', '3', '3', '3', '3', '1', '10', '10']);
    expect(INITIAL_CARDS.length).toBe(38);
  });

  it('WIP-лимит колонки виден числом «карточек / лимит»', () => {
    renderBoard();
    const todo = document.querySelector('section.column[data-col="todo"] .col-wip');
    expect(todo?.textContent?.replace(/\s+/g, ' ').trim()).toBe('3 / 6');
    expect(document.querySelector('section.column[data-col="triage"] .col-wip')).toBeNull();
  });
});

describe('доска: поиск и фильтры', () => {
  it('поиск по id оставляет одну карточку во всех колонках', () => {
    renderBoard();
    type(document.querySelector('input[aria-label="Поиск по карточкам"]') as HTMLInputElement, 'k4687');
    const visible = [...document.querySelectorAll('a.task-card')].map((node) => node.getAttribute('aria-label'));
    expect(visible.length).toBe(1);
    expect(visible[0]).toContain('k4687');
    expect(document.querySelector('.filters-bar')?.textContent).toContain('Поиск: k4687');
  });

  it('поиск по агенту и по тексту заголовка', () => {
    renderBoard();
    const search = document.querySelector('input[aria-label="Поиск по карточкам"]') as HTMLInputElement;
    type(search, 'coder-2j');
    expect([...document.querySelectorAll('a.task-card')].length).toBe(6);
    type(search, 'пустой Triage');
    expect([...document.querySelectorAll('a.task-card')].map((n) => n.getAttribute('aria-label'))).toEqual([
      expect.stringContaining('k4701'),
    ]);
  });

  it('фильтр по типу показывает только выбранный тип, сброс возвращает все', () => {
    renderBoard();
    const feat = [...document.querySelectorAll('.d1-opt input')].find(
      (node) => node.parentElement?.textContent === 'feat',
    ) as HTMLInputElement;
    click(feat);
    const types = new Set([...document.querySelectorAll('a.task-card')].map((node) => node.getAttribute('data-type')));
    expect(types).toEqual(new Set(['feat']));
    expect(document.querySelector('.filter-count')?.textContent).toBe('1');
    click(Array.from(document.querySelectorAll('.filter-panel-actions button')).find((b) => b.textContent === 'Сбросить всё')!);
    expect(document.querySelectorAll('a.task-card').length).toBe(38);
  });
});

describe('доска: валидация DnD', () => {
  const state = (overrides: Partial<PanelState>): PanelState =>
    ({
      intake: true,
      stopped: false,
      activeRelease: '',
      prerelease: { stage: 'idle', blocked: false },
      ...overrides,
    }) as PanelState;
  const card = (columnId: ColumnId, release?: string) =>
    ({ id: 'k1', columnId, release }) as (typeof INITIAL_CARDS)[number];

  it('правила переноса: приём, стоп, архив, релиз, Done', () => {
    expect(moveProblem(state({}), card('triage'), 'todo')).toBeNull();
    expect(moveProblem(state({ intake: false }), card('triage'), 'todo')?.kind).toBe('block');
    expect(moveProblem(state({ intake: false }), card('triage'), 'todo')?.text).toBe('Приём из Triage закрыт');
    expect(moveProblem(state({ stopped: true }), card('todo'), 'in_progress')?.text).toBe(
      'Стоп включён: этапы не берут новые карточки',
    );
    expect(moveProblem(state({}), card('todo'), 'archive')?.text).toBe('Archive только из Done');
    expect(moveProblem(state({}), card('archive'), 'todo')?.text).toBe('Из Archive карточку вернуть нельзя');
    expect(moveProblem(state({}), card('done'), 'archive')).toBeNull();
    expect(moveProblem(state({}), card('todo'), 'done')?.kind).toBe('confirm');
    expect(moveProblem(state({ prerelease: { stage: 'idle', blocked: true } }), card('done'), 'pre_release')?.kind).toBe('block');
    expect(moveProblem(state({ activeRelease: 'rel-17.12' }), card('todo', 'rel-17.11'), 'review')?.text).toBe(
      'Вне скоупа релиза rel-17.12',
    );
    expect(moveProblem(state({ activeRelease: 'rel-17.12' }), card('todo', 'rel-17.12'), 'review')).toBeNull();
  });

  it('закрытый приём реально блокирует перенос из Triage и показывает причину', () => {
    const host = renderBoard(<MoveHarness cardId="k4702" to="todo" />);
    click(host.querySelector('input[aria-label="Приём из Triage открыт"]')!);
    click(host.querySelector('[data-move]')!); // harness-кнопка переноса
    expect(cardsIn('triage')).toContain('k4702');
    expect([...document.querySelectorAll('.toast')].map((n) => n.textContent).join(' ')).toContain(
      'Приём из Triage закрыт',
    );
  });

  it('перенос в Done спрашивает подтверждение и после него двигает карточку', () => {
    const host = renderBoard(<MoveHarness cardId="k4702" to="done" />);
    click(host.querySelector('[data-move]')!);
    const dialog = document.querySelector('[role="alertdialog"]');
    expect(dialog?.textContent).toContain('manual_override: перенести k4702 в Done?');
    expect(cardsIn('done')).not.toContain('k4702');
    click(Array.from(dialog!.querySelectorAll('button')).find((b) => b.textContent?.includes('Подтвердить'))!);
    expect(cardsIn('done')).toContain('k4702');
    expect(cardsIn('triage')).not.toContain('k4702');
  });

  it('Archive принимает только из Done', () => {
    const host = renderBoard(<MoveHarness cardId="k4702" to="archive" />);
    click(host.querySelector('[data-move]')!);
    expect(cardsIn('archive')).not.toContain('k4702');
    expect([...document.querySelectorAll('.toast')].map((n) => n.textContent).join(' ')).toContain('Archive только из Done');
  });
});