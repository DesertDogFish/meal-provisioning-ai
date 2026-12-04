import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import TripsPage from './TripsPage';

import { ToastProvider } from '../components/ToastProvider';
import { AuthProvider } from '../components/AuthProvider';
import { clearTokens } from '../db/authStorage';
import { setBought } from '../utils/tripStaging';

/**
 * План plans/2026-10-31-ux-audit-cleanup-dedup.md (п.8, критерий): «открытие
 * списка = ≤2 запроса независимо от числа походов». Прогресс карточек приходит
 * в ответе GET /trips (TripServerProgress), клиент НЕ дёргает per-trip роуты
 * и НЕ считает deriveTripView; локальный стейдж «взято» лишь уточняет этап
 * shopping → store (сервер про localStorage не знает).
 */

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}) },
}));

import { api } from '../api/client';

const tripsFixture = [
  {
    id: 't1', userId: '1', name: 'Поход один', startDate: '2026-07-01', endDate: '2026-07-03',
    defaultPeople: 2, days: [{ id: 'd1', dayDate: '2026-07-01', meals: [{}, {}] }],
    menuApproved: true, // redesign п.4: фикстура утверждена, чтобы воркфлоу шёл дальше ①
    progress: { stage: 'shopping', meals: 2, checklistTotal: 5, facts: 0, factsTotal: 5, totalCost: 1000, costPerPerson: 500 },
  },
  {
    id: 't2', userId: '1', name: 'Поход два', startDate: '2026-08-01', endDate: '2026-08-02',
    defaultPeople: 3, days: [{ id: 'd2', dayDate: '2026-08-01', meals: [{}] }],
    menuApproved: true, // redesign п.4
    progress: { stage: 'checks', meals: 1, checklistTotal: 3, facts: 2, factsTotal: 3, totalCost: 900, costPerPerson: 300 },
  },
];

const renderPage = () =>
  render(
    <MemoryRouter>
      <AuthProvider>
        <ToastProvider>
          <TripsPage />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );

beforeEach(async () => {
  vi.clearAllMocks();
  // Быстрый старт по кэшу профиля (фикс «минуты на спиннере»): без сброса
  // профиль из прошлого теста перебивает мок /auth/me и роль не применяется.
  await clearTokens();
  localStorage.clear();
  localStorage.setItem('accessToken', 'mock-access-token-1');
  (api.get as any).mockImplementation((path: string) => {
    if (path === '/auth/me') return Promise.resolve({ id: '1', email: 'a@b.c', role: 'ADMIN' });
    if (path === '/trips') return Promise.resolve(tripsFixture);
    return Promise.reject({ status: 404, detail: `unexpected ${path}` });
  });
});

describe('TripsPage — прогресс из ответа списка (cleanup-п.8)', () => {
  it('прогресс — ОДИН запрос GET /trips (никаких per-trip N+1); KB-15 добирает только отметки', async () => {
    renderPage();
    await screen.findByTestId('trip-progress-t1');
    const dataCalls = (api.get as any).mock.calls.filter((c: any[]) => c[0] !== '/auth/me');
    // прогресс считается из ответа списка — per-trip роутов для него нет
    expect(dataCalls.filter((c: any[]) => !/\/checklist-bought$/.test(c[0]))).toEqual([['/trips']]);
    // KB-15: отметки «взято» серверные → РОВНО по одному лёгкому GET на
    // показанный поход (не «сколько получилось»): ни дублей, ни пропусков.
    const boughtCalls = dataCalls.filter((c: any[]) => /\/checklist-bought$/.test(c[0]));
    expect(boughtCalls).toEqual([['/trips/t1/checklist-bought'], ['/trips/t2/checklist-bought']]);
    expect(boughtCalls).toHaveLength(tripsFixture.length);
    const boughtTripIds = boughtCalls.map((c: any[]) => String(c[0]).split('/')[2]);
    expect(boughtTripIds).toHaveLength(new Set(boughtTripIds).size); // все tripId уникальны
  });

  it('карточка ③ «Магазин»: самая ранняя незакрытая часть — закупка собрана, не взято ничего (0/5)', async () => {
    renderPage();
    const row = await screen.findByTestId('trip-progress-t1');
    expect(row.textContent).toContain('Магазин');
    expect(row.textContent).toContain('0/5');
  });

  it('карточка t2: чеки введены (2/3), но ничего не взято → этап ③ «Магазин» 0/3, а не «Чеки»', async () => {
    renderPage();
    const row = await screen.findByTestId('trip-progress-t2');
    expect(row.textContent).toContain('Магазин');
    expect(row.textContent).toContain('0/3');
    expect(row.textContent).not.toContain('Чеки');
  });

  it('локальные отметки «взято» уточняют прогресс этапа ③ (2/5)', async () => {
    setBought('t1', new Set(['i1@1000', 'i2@2000']));
    renderPage();
    const row = await screen.findByTestId('trip-progress-t1');
    expect(row.textContent).toContain('Магазин');
    expect(row.textContent).toContain('2/5');
  });
});

describe('TripsPage — прогресс по самой ранней незакрытой части (bugs-trip-list п.3)', () => {
  const checksAheadTrip = [{
    id: 'x1', userId: '1', name: 'Поход чеки впереди', startDate: '2026-07-01', endDate: '2026-07-02',
    defaultPeople: 2, days: [{ id: 'dx', dayDate: '2026-07-01', meals: [{}] }],
    menuApproved: true, // redesign п.4
    // все чеки введены (4/4), но закупка не закрыта (взято 1 из 4):
    // старая логика «по нарастающей» рисовала ПОЛНУЮ полосу этапа ④
    progress: { stage: 'checks', meals: 1, checklistTotal: 4, facts: 4, factsTotal: 4, totalCost: 800, costPerPerson: 400 },
  }];

  beforeEach(() => {
    (api.get as any).mockImplementation((path: string) => {
      if (path === '/auth/me') return Promise.resolve({ id: '1', email: 'a@b.c', role: 'ADMIN' });
      if (path === '/trips') return Promise.resolve(checksAheadTrip);
      return Promise.reject({ status: 404, detail: `unexpected ${path}` });
    });
    setBought('x1', new Set(['i1@100']));
  });

  it('facts>0, bought<checklistTotal → stage=«Магазин», полоса НЕ полная', async () => {
    renderPage();
    const row = await screen.findByTestId('trip-progress-x1');
    expect(row.textContent).toContain('Магазин');
    expect(row.textContent).not.toContain('Чеки');
    const bar = row.querySelector('.trip-card__bar > span') as HTMLElement | null;
    expect(bar).toBeTruthy();
    expect(bar!.style.width).not.toBe('100%');
  });
});

describe('TripsPage — честный прогресс этапа ① (transparency-п.6)', () => {
  const menuTrip = [{
    id: 't3', userId: '1', name: 'Поход меню', startDate: '2026-09-01', endDate: '2026-09-04',
    defaultPeople: 2,
    menuApproved: true, // redesign п.4: меню утверждено → этап ② виден
    days: [
      { id: 'd31', dayDate: '2026-09-01', meals: [{}, {}] },
      { id: 'd32', dayDate: '2026-09-02', meals: [] },
      { id: 'd33', dayDate: '2026-09-03', meals: [] },
      { id: 'd34', dayDate: '2026-09-04', meals: [] },
    ],
    progress: { stage: 'menu', meals: 2, checklistTotal: 0, facts: 0, factsTotal: 0, totalCost: 0, costPerPerson: 0 },
  }];

  beforeEach(() => {
    (api.get as any).mockImplementation((path: string) => {
      if (path === '/auth/me') return Promise.resolve({ id: '1', email: 'a@b.c', role: 'ADMIN' });
      if (path === '/trips') return Promise.resolve(menuTrip);
      return Promise.reject({ status: 404, detail: `unexpected ${path}` });
    });
  });

  // bugs-trip-list п.3: семантика «по нижней границе» — меню t3 собрано (2 приёма),
  // а список закупки пуст → самая ранняя незакрытая часть воркфлоу = этап ②.
  // Знаменатель «2/12» (дни×3) по-прежнему не выдумывается.
  it('меню собрано, закупка пуста → этап ② «Проверка»: «0 поз.», НЕ «2/12»', async () => {
    renderPage();
    const row = await screen.findByTestId('trip-progress-t3');
    expect(row.textContent).toContain('Проверка'); // redesign п.1: подпись этапа ②
    expect(row.textContent).toContain('0 поз.');
    expect(row.textContent).not.toContain('2/12');
  });

  it('меню НЕ собрано (0 приёмов) → этап ① «Меню» без процентной полосы', async () => {
    (api.get as any).mockImplementation((path: string) => {
      if (path === '/auth/me') return Promise.resolve({ id: '1', email: 'a@b.c', role: 'ADMIN' });
      if (path === '/trips') return Promise.resolve([{
        ...menuTrip[0], id: 't4', name: 'Пустое меню', menuApproved: false, // redesign п.4: не утверждено → ①
        days: [{ id: 'd41', dayDate: '2026-09-01', meals: [] }],
        progress: { stage: 'menu', meals: 0, checklistTotal: 0, facts: 0, factsTotal: 0, totalCost: 0, costPerPerson: 0 },
      }]);
      return Promise.reject({ status: 404, detail: `unexpected ${path}` });
    });
    renderPage();
    const row = await screen.findByTestId('trip-progress-t4');
    expect(row.textContent).toContain('Меню');
    expect(row.textContent).toContain('0 приёмов');
    // redesign п.4: полоса есть всегда (5 равных сегментов); пустой поход — 0%
    const bar = row.querySelector('.trip-card__bar > span') as HTMLElement | null;
    expect(bar).toBeTruthy();
    expect(bar!.style.width).toBe('0%');
  });
});

describe('TripsPage — гидрация «взято» с ограниченной параллельностью (KB-15)', () => {
  /** 6 походов: без лимита ушли бы 6 одновременных GET (упираемся в сокеты). */
  const manyTrips = Array.from({ length: 6 }, (_, i) => ({
    id: `m${i + 1}`, userId: '1', name: `Поход ${i + 1}`,
    startDate: '2026-07-01', endDate: '2026-07-02', defaultPeople: 2,
    days: [{ id: `md${i + 1}`, dayDate: '2026-07-01', meals: [{}] }],
    progress: { stage: 'shopping', meals: 1, checklistTotal: 5, facts: 0, factsTotal: 5, totalCost: 0, costPerPerson: 0 },
  }));

  it('не больше 4 одновременных GET /checklist-bought (и ни одного лишнего вызова)', async () => {
    const pending: Array<() => void> = [];
    let inFlight = 0;
    let maxInFlight = 0;
    let boughtCalls = 0;

    (api.get as any).mockImplementation((path: string) => {
      if (path === '/auth/me') return Promise.resolve({ id: '1', email: 'a@b.c', role: 'ADMIN' });
      if (path === '/trips') return Promise.resolve(manyTrips);
      if (/\/checklist-bought$/.test(path)) {
        boughtCalls += 1;
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        return new Promise(resolve => {
          pending.push(() => { inFlight -= 1; resolve([]); });
        });
      }
      return Promise.reject({ status: 404, detail: `unexpected ${path}` });
    });

    renderPage();
    await screen.findByTestId('trip-progress-m1');

    // первый «батч» — ровно 4 запроса, остальные ждут освобождения слота
    await waitFor(() => expect(pending).toHaveLength(4));
    expect(maxInFlight).toBe(4);
    // новых сетевых вызовов кроме одного GET /trips не появилось
    expect(boughtCalls).toBe(4);

    // отпускаем всё, что висит, чтобы воркеры доели очередь (по одному GET на поход)
    await act(async () => {
      for (let guard = 0; guard < 20 && pending.length > 0; guard++) {
        for (const release of pending.splice(0)) release();
        await Promise.resolve();
        await new Promise(r => setTimeout(r, 0));
      }
    });
    expect(maxInFlight).toBeLessThanOrEqual(4);
    expect(boughtCalls).toBe(manyTrips.length);   // ни дублей, ни пропусков
  });
});
