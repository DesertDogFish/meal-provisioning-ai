// @vitest-environment happy-dom
/* k5167 · Боковая панель: фильтры по колонке, метке и приоритету - чипы со
   счётчиками, сброс, пустое состояние и состояние в query-параметрах.
   Рендер - через react/react-dom самого приложения (у корневого репозитория
   своя копия React, поэтому @testing-library/react даёт два React). */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EMPTY_FILTERS,
  applyFilters,
  filtersFromQuery,
  filtersToQuery,
  toggleFilter,
} from '../api/filters';
import { Sidebar } from './Sidebar';
import { INITIAL_CARDS, type PanelCard } from './panelData';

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

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="search">{location.search}</output>;
}

function renderSidebar(cards: readonly PanelCard[] = INITIAL_CARDS, route = '/') {
  return mount(
    <MemoryRouter initialEntries={[route]}>
      <Sidebar cards={cards} />
      <LocationProbe />
    </MemoryRouter>,
  );
}

function search(): string {
  return document.querySelector('[data-testid="search"]')?.textContent ?? '';
}

function query(): URLSearchParams {
  return new URLSearchParams(search());
}

function chip(facet: string, value: string): HTMLButtonElement | null {
  return document.querySelector('button[data-facet="' + facet + '"][data-value="' + value + '"]');
}

function chipCount(facet: string, value: string): string {
  return chip(facet, value)?.querySelector('.sb-filter-count')?.textContent ?? '';
}

function visibleIds(): string[] {
  return [...document.querySelectorAll('a.task-card')].map(
    (node) => node.getAttribute('aria-label')?.split(':')[0] ?? '',
  );
}

const ids = (cards: readonly PanelCard[]) => cards.map((card) => card.id).sort();

describe('боковая панель: фильтры', () => {
  it('чип колонки оставляет карточки только выбранной колонки и пишется в query', () => {
    renderSidebar();
    expect(visibleIds().length).toBe(INITIAL_CARDS.length);

    click(chip('columns', 'triage')!);

    expect(visibleIds().sort()).toEqual(ids(INITIAL_CARDS.filter((card) => card.columnId === 'triage')));
    expect(query().get('col')).toBe('triage');
    expect(chip('columns', 'triage')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('чип метки оставляет карточки выбранного типа', () => {
    renderSidebar();

    click(chip('labels', 'bug')!);

    expect(visibleIds().sort()).toEqual(ids(INITIAL_CARDS.filter((card) => card.type === 'bug')));
    expect([...document.querySelectorAll('a.task-card')].every((node) => node.getAttribute('data-type') === 'bug')).toBe(true);
  });

  it('сочетание фасетов: между фасетами И, внутри фасета ИЛИ', () => {
    renderSidebar();

    click(chip('columns', 'triage')!);
    click(chip('labels', 'bug')!);
    expect(visibleIds().sort()).toEqual(['k4702', 'k4708']);

    click(chip('labels', 'docs')!);
    expect(visibleIds().sort()).toEqual(['k4702', 'k4705', 'k4708', 'k4712']);
    expect(query().get('label')).toBe('bug,docs');
  });

  it('счётчики пересчитываются при смене фильтра, а свой фасет не съедает сам себя', () => {
    renderSidebar();
    expect(chipCount('labels', 'bug')).toBe(String(INITIAL_CARDS.filter((card) => card.type === 'bug').length));

    click(chip('columns', 'triage')!);

    expect(chipCount('columns', 'triage')).toBe('5');
    expect(chipCount('labels', 'bug')).toBe('2');
    expect(chipCount('labels', 'docs')).toBe('2');
    expect(chipCount('priorities', 'P0')).toBe('0');
  });

  it('«Сбросить» возвращает все карточки и чистит query', () => {
    renderSidebar();

    click(chip('columns', 'triage')!);
    click(chip('priorities', 'P2')!);
    expect(visibleIds().length).toBe(2);

    click([...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Сбросить')!);

    expect(visibleIds().length).toBe(INITIAL_CARDS.length);
    expect(search()).toBe('');
  });

  it('пусто по фильтру: честное сообщение и сброс прямо из пустого состояния', () => {
    renderSidebar();

    click(chip('columns', 'pre_release')!);
    click(chip('labels', 'docs')!);

    expect(visibleIds()).toEqual([]);
    expect(document.querySelector('.sb-live-empty')?.textContent).toContain('Нет карточек по фильтру.');

    click(document.querySelector('.sb-live-empty button')!);

    expect(visibleIds().length).toBe(INITIAL_CARDS.length);
    expect(search()).toBe('');
  });

  it('query-параметры: адрес задаёт фильтры, а чужие параметры фильтр не трогает', () => {
    renderSidebar(INITIAL_CARDS, '/?col=triage&label=bug&priority=P2');

    expect(visibleIds()).toEqual(['k4702']);
    expect(chip('columns', 'triage')?.getAttribute('aria-pressed')).toBe('true');
    expect(chip('labels', 'bug')?.getAttribute('aria-pressed')).toBe('true');
    expect(chip('priorities', 'P2')?.getAttribute('aria-pressed')).toBe('true');

    click(chip('labels', 'bug')!);

    expect(query().get('col')).toBe('triage');
    expect(query().get('priority')).toBe('P2');
    expect(query().get('label')).toBeNull();
  });

  it('мусор в адресе не ломает панель: неизвестное значение отбрасывается', () => {
    renderSidebar(INITIAL_CARDS, '/?col=nowhere&label=bug');

    expect(chip('columns', 'nowhere')).toBeNull();
    expect(visibleIds().sort()).toEqual(ids(INITIAL_CARDS.filter((card) => card.type === 'bug')));

    click(chip('labels', 'docs')!);
    expect(query().get('col')).toBeNull();
    expect(query().get('label')).toBe('bug,docs');
  });
});

describe('фильтры: чистые правила', () => {
  it('applyFilters: пустой фильтр - все карточки, фасеты объединяются через И', () => {
    expect(applyFilters(INITIAL_CARDS, EMPTY_FILTERS).length).toBe(INITIAL_CARDS.length);
    expect(applyFilters(INITIAL_CARDS, { ...EMPTY_FILTERS, columns: ['triage'], labels: ['bug'] }).map((card) => card.id))
      .toEqual(['k4702', 'k4708']);
  });

  it('query: пустой фильтр не оставляет параметров, round-trip сохраняет значения', () => {
    expect(filtersToQuery(EMPTY_FILTERS).toString()).toBe('');

    const state = toggleFilter(toggleFilter(EMPTY_FILTERS, 'columns', 'review'), 'priorities', 'P1');
    expect(filtersFromQuery(filtersToQuery(state))).toEqual(state);
  });
});
