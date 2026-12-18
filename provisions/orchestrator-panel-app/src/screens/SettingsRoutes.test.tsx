// @vitest-environment happy-dom
/* k5038 · маршруты настроек S6: /settings/access и /settings/experiments открываются
   и прямым адресом, и из навигации «Настройки», а таб хедера остаётся активным.
   Адрес проверяется пробой location, а не только наличием текста на экране. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../App';

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-state');
});

afterEach(cleanup);

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
}

function renderApp(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

function tabs(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Разделы оркестратора' });
}

function activeTab(): string | null {
  return tabs().getAttribute('data-active');
}

function currentPath(): string {
  return screen.getByTestId('location').textContent ?? '';
}

describe('маршруты настроек', () => {
  it('прямой адрес /settings/access открывает «Доступ» при активном табе «Настройки»', async () => {
    renderApp('/settings/access');

    expect(await screen.findByRole('region', { name: 'Доступ' })).toBeTruthy();
    expect(activeTab()).toBe('settings');
    expect(currentPath()).toBe('/settings/access');
  });

  it('прямой адрес /settings/experiments открывает настройки экспериментов', async () => {
    renderApp('/settings/experiments');

    expect(await screen.findByLabelText('maxConcurrent')).toBeTruthy();
    expect(activeTab()).toBe('settings');
    expect(currentPath()).toBe('/settings/experiments');
  });

  it('пункты S6 ведут на свои маршруты, а не в ?state=', async () => {
    renderApp('/settings');
    fireEvent.click(await screen.findByRole('link', { name: 'Доступ' }));

    expect(await screen.findByRole('region', { name: 'Доступ' })).toBeTruthy();
    expect(currentPath()).toBe('/settings/access');
    expect(activeTab()).toBe('settings');

    fireEvent.click(within(tabs()).getByRole('link', { name: 'Настройки' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Эксперименты' }));

    expect(await screen.findByLabelText('maxConcurrent')).toBeTruthy();
    expect(currentPath()).toBe('/settings/experiments');
    expect(activeTab()).toBe('settings');
  });
});
