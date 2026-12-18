// @vitest-environment happy-dom
/* k5742 · маршрут /card/:id: адрес drawer'а открывает карточку поверх доски,
   неизвестный id получает сообщение и доску, legacy /card остаётся прежним. */
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

/* legacy-прототип вешает поведение на разметку при импорте: маршрут проверяем без него */
vi.mock('../legacy/card.js', () => ({}));

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-state');
});

afterEach(cleanup);

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="path">{location.pathname}</output>;
}

function renderApp(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
}

const boardColumns = () => document.querySelectorAll('section.column').length;

describe('/card/:id', () => {
  it('открывает drawer карточки с этим id', async () => {
    renderApp('/card/k4687');
    const dialog = await screen.findByRole('dialog');
    expect(dialog.querySelector('.drawer-id')?.textContent).toBe('k4687');
    expect(boardColumns()).toBe(8);
    expect(screen.getByTestId('path').textContent).toBe('/board');
  });

  it('неизвестный id - доска с сообщением, без drawer', async () => {
    renderApp('/card/k9999');
    expect(await screen.findByText('k9999 нет на доске')).toBeTruthy();
    expect(screen.getByTestId('path').textContent).toBe('/board');
    expect(boardColumns()).toBe(8);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('/card без id - прежний legacy-экран', () => {
    renderApp('/card');
    expect(document.querySelector('.app-screen')).toBeTruthy();
    expect(document.querySelector('.panel-full')).toBeNull();
  });
});
