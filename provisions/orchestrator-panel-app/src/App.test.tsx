// @vitest-environment happy-dom
/* k4936 · маршруты и навигация: табы каркаса ведут на новые экраны (доска, метрики,
   журнал, настройки), эксперименты живут под метриками и настройками, а классические
   адреса дизайна остаются fallback-ом вне табов. Поведение, не снимки DOM. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-state');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderApp(entry = '/') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <App />
    </MemoryRouter>,
  );
}

function panelRootEl(): HTMLElement {
  const root = document.querySelector<HTMLElement>('.orch-panel-root');
  if (!root) throw new Error('контейнер панели не отрендерен');
  return root;
}

function tabs(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Разделы оркестратора' });
}

function tab(name: string): HTMLElement {
  return within(tabs()).getByRole('link', { name });
}

function tabLinks(): (string | null)[][] {
  return [...tabs().querySelectorAll('a')].map((link) => [link.textContent, link.getAttribute('href')]);
}

const boardColumns = () => document.querySelectorAll('section.column').length;

describe('маршруты и табы', () => {
  it('табы каркаса ведут на новые экраны, а не на классические адреса', () => {
    renderApp('/board');
    expect(tabLinks()).toEqual([
      ['Доска', '/board'],
      ['Агенты', '/agents'],
      ['Релизы', '/releases'],
      ['Метрики', '/metrics'],
      ['Журнал', '/journal'],
      ['Настройки', '/settings'],
    ]);
    expect(tabs().querySelectorAll('a[href^="/0"]').length).toBe(0);
  });

  it('клик по табам открывает экран в каркасе и переключает активный таб', async () => {
    renderApp('/board');
    expect(boardColumns()).toBe(8);
    expect(tabs().getAttribute('data-active')).toBe('board');

    fireEvent.click(tab('Метрики'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Метрики' })).toBeTruthy();
    expect(tabs().getAttribute('data-active')).toBe('metrics');

    fireEvent.click(tab('Журнал'));
    expect(await screen.findByRole('region', { name: 'Журнал событий оркестратора' })).toBeTruthy();
    expect(tabs().getAttribute('data-active')).toBe('journal');

    fireEvent.click(tab('Настройки'));
    await waitFor(() => expect(document.querySelector('.raw-host')).toBeTruthy());
    expect(tabs().getAttribute('data-active')).toBe('settings');

    fireEvent.click(tab('Доска'));
    expect(boardColumns()).toBe(8);
    expect(tabs().getAttribute('data-active')).toBe('board');
  });

  it('тема light/dark переключается и держится при переходах по табам', async () => {
    renderApp('/board');
    expect(panelRootEl().dataset.theme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: /Переключить тему/ }));
    expect(panelRootEl().dataset.theme).toBe('dark');

    fireEvent.click(tab('Метрики'));
    await screen.findByRole('heading', { level: 1, name: 'Метрики' });
    expect(panelRootEl().dataset.theme).toBe('dark');

    fireEvent.click(tab('Журнал'));
    await screen.findByRole('region', { name: 'Журнал событий оркестратора' });
    expect(panelRootEl().dataset.theme).toBe('dark');
  });

  it('обход табов не пишет ошибок в консоль', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderApp('/board');

    fireEvent.click(tab('Метрики'));
    await screen.findByRole('heading', { level: 1, name: 'Метрики' });
    fireEvent.click(tab('Журнал'));
    await screen.findByRole('region', { name: 'Журнал событий оркестратора' });
    fireEvent.click(tab('Настройки'));
    await waitFor(() => expect(document.querySelector('.raw-host')).toBeTruthy());
    fireEvent.click(tab('Доска'));

    expect(error.mock.calls.map((call) => call.map(String).join(' '))).toEqual([]);
  });
});

describe('эксперименты', () => {
  it('подключены под метриками: /metrics/experiments', async () => {
    renderApp('/metrics/experiments');
    expect(await screen.findByRole('button', { name: /Запустить эксперимент/ })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Эксперименты' })).toBeTruthy();
    expect(tabs().getAttribute('data-active')).toBe('metrics');
  });

  it('алиас /experiments уводит в /metrics/experiments', async () => {
    renderApp('/experiments');
    expect(await screen.findByRole('button', { name: /Запустить эксперимент/ })).toBeTruthy();
    expect(tabs().getAttribute('data-active')).toBe('metrics');
  });

  it('настройки экспериментов открываются в настройках: /settings/experiments', async () => {
    renderApp('/settings/experiments');
    expect(await screen.findByLabelText('maxConcurrent')).toBeTruthy();
    expect(tabs().getAttribute('data-active')).toBe('settings');
  });
});

describe('настройки', () => {
  it('пункт «Доступ» открывает экран доступа, таб «Настройки» остаётся активным', async () => {
    renderApp('/settings');
    fireEvent.click(screen.getByRole('link', { name: 'Доступ' }));
    expect(await screen.findByRole('region', { name: 'Доступ' })).toBeTruthy();
    expect(tabs().getAttribute('data-active')).toBe('settings');
  });

  it('пункт «Эксперименты» открывает настройки экспериментов, таб «Настройки» остаётся активным', async () => {
    renderApp('/settings');
    fireEvent.click(screen.getByRole('link', { name: 'Эксперименты' }));
    expect(await screen.findByLabelText('maxConcurrent')).toBeTruthy();
    expect(tabs().getAttribute('data-active')).toBe('settings');
  });
});

describe('классический вид', () => {
  it('старые адреса дизайна остаются fallback-ом вне табов', () => {
    renderApp('/04-metrics');
    expect(document.querySelector('.app-screen')).toBeTruthy();
    expect(document.querySelector('.raw-host')).toBeNull();

    const classicTabs = document.querySelector('.app-tabs');
    expect(classicTabs).toBeTruthy();
    expect(classicTabs?.querySelector('a[href="/04-metrics"]')).toBeTruthy();
    expect(classicTabs?.querySelector('a[href="/metrics"]')).toBeNull();
  });
});
