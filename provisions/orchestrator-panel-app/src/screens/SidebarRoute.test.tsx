// @vitest-environment happy-dom
/* k5179 · маршрут /sidebar: живая боковая панель с фильтрами подключена к странице,
   фильтры читаются из query и пишутся обратно, сброс чистит адрес; сырой макет
   владельца остаётся на классическом /07-sidebar. Поведение, не снимки DOM. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../App';
import { INITIAL_CARDS, type PanelCard } from '../components/panelData';

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="search">{location.search}</output>;
}

function renderRoute(entry = '/sidebar') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

afterEach(() => cleanup());

function search(): string {
  return document.querySelector('[data-testid="search"]')?.textContent ?? '';
}

function chip(facet: string, value: string): HTMLButtonElement | null {
  return document.querySelector('button[data-facet="' + facet + '"][data-value="' + value + '"]');
}

function visibleIds(): string[] {
  return [...document.querySelectorAll('a.task-card')].map(
    (node) => node.getAttribute('aria-label')?.split(':')[0] ?? '',
  );
}

const ids = (cards: readonly PanelCard[]) => cards.map((card) => card.id).sort();

describe('маршрут /sidebar', () => {
  it('открывает живую боковую панель с фильтрами, а не сырой макет', () => {
    renderRoute();

    expect(screen.getByRole('complementary', { name: 'Боковая панель оркестратора' })).toBeTruthy();
    expect(screen.getByLabelText('Фильтры карточек')).toBeTruthy();
    expect(visibleIds().length).toBe(INITIAL_CARDS.length);
    expect(document.querySelector('.raw-host')).toBeNull();
  });

  it('фильтры из query применяются при открытии страницы', () => {
    renderRoute('/sidebar?col=triage&label=bug');

    expect(visibleIds().sort()).toEqual(
      ids(INITIAL_CARDS.filter((card) => card.columnId === 'triage' && card.type === 'bug')),
    );
    expect(chip('columns', 'triage')?.getAttribute('aria-pressed')).toBe('true');
    expect(chip('labels', 'bug')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('чип фильтра меняет список и пишется в query, сброс возвращает всё', () => {
    renderRoute();

    fireEvent.click(chip('columns', 'review')!);

    expect(visibleIds().sort()).toEqual(ids(INITIAL_CARDS.filter((card) => card.columnId === 'review')));
    expect(search()).toBe('?col=review');

    fireEvent.click([...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Сбросить')!);

    expect(visibleIds().length).toBe(INITIAL_CARDS.length);
    expect(search()).toBe('');
  });

  it('сырой макет владельца остаётся на классическом /07-sidebar', () => {
    renderRoute('/07-sidebar');

    expect(document.querySelector('.app-screen')).toBeTruthy();
    expect(document.querySelector('.sb-live')).toBeNull();
  });
});
