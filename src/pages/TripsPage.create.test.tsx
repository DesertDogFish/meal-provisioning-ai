import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import TripsPage from './TripsPage';

import { ToastProvider } from '../components/ToastProvider';
import { AuthProvider } from '../components/AuthProvider';
import { clearTokens } from '../db/authStorage';

/**
 * Navigation-п.9: создание похода открывает поход (этап ① «Меню»), а не
 * возвращает в список — воркфлоу «создал → добавил первый приём» без ручного
 * поиска. Ответ POST /trips уже содержит id (real TripResponse и mock-паритет);
 * фолбэк без id — прежнее поведение (список + обновление). Отмена — остаёмся
 * в списке.
 */

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}) },
}));

import { api } from '../api/client';

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>;
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/trips']}>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/trips" element={<TripsPage />} />
            <Route path="/trips/:id" element={<LocationProbe />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );

const fillAndSubmit = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Создать поход' }));
  await screen.findByLabelText('Название');
  fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Новый поход' } });
  // DateRange: нативные input#start-date/#end-date, значение ISO (паттерн TripForm.test)
  const dateInput = (id: string) => document.querySelector(`[id="${id}"]`) as HTMLInputElement;
  fireEvent.change(dateInput('start-date'), { target: { value: '2026-09-01' } });
  fireEvent.change(dateInput('end-date'), { target: { value: '2026-09-03' } });
  fireEvent.click(screen.getByRole('button', { name: 'Создать' }));
};

beforeEach(async () => {
  vi.clearAllMocks();
  // Быстрый старт по кэшу профиля (фикс «минуты на спиннере»): без сброса
  // профиль из прошлого теста перебивает мок /auth/me и роль не применяется.
  await clearTokens();
  localStorage.clear();
  localStorage.setItem('accessToken', 'mock-access-token-1');
  (api.get as any).mockImplementation((path: string) => {
    if (path === '/auth/me') return Promise.resolve({ id: '1', email: 'a@b.c', role: 'ADMIN' });
    if (path === '/trips') return Promise.resolve([]);
    return Promise.reject({ status: 404, detail: `unexpected ${path}` });
  });
});

describe('TripsPage — создание похода открывает поход (navigation-п.9)', () => {
  it('после POST /trips — переход на /trips/<newId>?stage=menu и тост-подсказка', async () => {
    (api.post as any).mockResolvedValue({
      id: 't-new', name: 'Новый поход', startDate: '2026-09-01', endDate: '2026-09-03',
      defaultPeople: 4, days: [{ id: 'd1', dayDate: '2026-09-01', meals: [] }],
    });
    renderPage();
    await screen.findByText('У вас пока нет походов');
    await fillAndSubmit();
    await waitFor(() => {
      const loc = screen.getByTestId('loc').textContent ?? '';
      expect(loc).toBe('/trips/t-new?stage=menu');
    });
    expect(screen.getByText('Поход создан — добавьте первый приём пищи')).toBeTruthy();
  });

  it('числовой id из real-ответа приводится к строке в URL', async () => {
    (api.post as any).mockResolvedValue({ id: 42, name: 'Новый поход' });
    renderPage();
    await screen.findByText('У вас пока нет походов');
    await fillAndSubmit();
    await waitFor(() => {
      expect(screen.getByTestId('loc').textContent).toBe('/trips/42?stage=menu');
    });
  });

  it('фолбэк: ответ без id — остаёмся в списке, список перечитан', async () => {
    (api.post as any).mockResolvedValue({});
    renderPage();
    await screen.findByText('У вас пока нет походов');
    await fillAndSubmit();
    await waitFor(() => {
      expect(screen.getByText('Поход успешно создан')).toBeTruthy();
    });
    expect(screen.queryByTestId('loc')).toBeNull();
    // GET /trips: первичная загрузка + перечитка после создания
    const listCalls = (api.get as any).mock.calls.filter((c: any[]) => c[0] === '/trips');
    expect(listCalls.length).toBe(2);
  });

  it('отмена создания — остаёмся в списке (без запроса)', async () => {
    renderPage();
    await screen.findByText('У вас пока нет походов');
    fireEvent.click(screen.getByRole('button', { name: 'Создать поход' }));
    await screen.findByLabelText('Название');
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByLabelText('Название')).toBeNull());
    expect(api.post).not.toHaveBeenCalled();
    expect(screen.queryByTestId('loc')).toBeNull();
  });
});

describe('TripsPage — «Создать поход» в шапке и «Отчёт» в kebab (bugs-trip-list пп.1–2)', () => {
  const tripsFixture = [{
    id: 't1', userId: '1', name: 'Поход один', startDate: '2026-07-01', endDate: '2026-07-03',
    defaultPeople: 2, days: [{ id: 'd1', dayDate: '2026-07-01', meals: [{}, {}] }],
    progress: { stage: 'shopping', meals: 2, checklistTotal: 5, facts: 0, factsTotal: 5, totalCost: 1000, costPerPerson: 500 },
  }];

  const renderList = () =>
    render(
      <MemoryRouter initialEntries={['/trips']}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/trips" element={<TripsPage />} />
              <Route path="/trips/:id/report" element={<LocationProbe />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );

  beforeEach(() => {
    (api.get as any).mockImplementation((path: string) => {
      if (path === '/auth/me') return Promise.resolve({ id: '1', email: 'a@b.c', role: 'ADMIN' });
      if (path === '/trips') return Promise.resolve(tripsFixture);
      if (/\/checklist-bought$/.test(path)) return Promise.resolve([]);
      return Promise.reject({ status: 404, detail: `unexpected ${path}` });
    });
  });

  it('п.1: кнопка создания — в шапке, без класса позиционирования trips-fab (FAB удалён)', async () => {
    renderList();
    const btn = await screen.findByRole('button', { name: 'Создать поход' });
    expect(btn.className).not.toContain('trips-fab');
    // кнопка — потомок шапки (flex-контейнер заголовка), как на Продуктах/Блюдах
    expect(btn.closest('div.flex')).toBeTruthy();
  });

  it('п.2: в kebab карточки есть пункт «Отчёт» — клик ведёт на /trips/:id/report', async () => {
    renderList();
    await screen.findByTestId('trip-progress-t1');
    fireEvent.click(screen.getByTestId('trip-card-kebab-t1'));
    const report = await screen.findByTestId('trip-report-t1');
    expect(report.textContent).toContain('Отчёт');
    fireEvent.click(report);
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/trips/t1/report'));
  });
});

// BUG-002 (tasks/bugs-page-headers.md п.2): шапка страницы — hero-блок с арт-слоем.
describe('TripsPage — BUG-002: hero-шапка', () => {
  it('шапка — page-hero: арт-слой aria-hidden, h1 «Походы» внутри блока', async () => {
    renderPage();
    const hero = await screen.findByTestId('page-hero');
    const art = hero.querySelector('.page-hero__art');
    expect(art).toBeTruthy();
    expect(art?.getAttribute('aria-hidden')).toBe('true');
    expect(hero).toContainElement(screen.getByRole('heading', { level: 1 }));
  });
});
