import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { ToastProvider } from '../components/ToastProvider';
import { api } from '../api/client';
import { loadTripBundle } from '../utils/tripLoader';

import { useTripDetail } from './useTripDetail';

/**
 * k1647 / срез 2 (решение владельца 10.12.2026): «кнопки нам нахер не нужны,
 * мы делаем переход в следующую стадию и подтверждаем переход, а в вебе даже
 * не подтверждаем — это автоматом происходит».
 *
 * Контракт хука:
 * - переход ВПЕРЁД ставит флаг сам (POST /menu-approval или /shopping-approval),
 *   без диалога «Утвердить меню?»/«Утвердить состав?» и без участия пользователя;
 * - переход НАЗАД флаги не снимает и запросов не делает;
 * - правка меню/закупки сбрасывает флаг на сервере (k1681) — следующий переход
 *   вперёд обязан поставить его снова.
 */

/** Сервер-мок: approvals — toggle, как POST в TripService и mockTripsPart1. */
const server = vi.hoisted(() => ({ menuApproved: false, shoppingApproved: false }));

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(async () => []),
    post: vi.fn(async (url: string) => {
      if (url.endsWith('/menu-approval')) server.menuApproved = !server.menuApproved;
      if (url.endsWith('/shopping-approval')) server.shoppingApproved = !server.shoppingApproved;
      return {
        id: '37',
        menuApproved: server.menuApproved,
        shoppingApproved: server.shoppingApproved,
      };
    }),
    put: vi.fn(async () => ({})),
    del: vi.fn(async () => ({})),
    onSessionLost: vi.fn(() => () => {}),
  },
  getRecipes: vi.fn(async () => []),
  getTripRecipes: vi.fn(async () => []),
}));
vi.mock('../api/tripEdits', () => ({ getTripEdits: vi.fn(async () => []) }));
vi.mock('../api/tripManualItems', () => ({ getManualItems: vi.fn(async () => []), deleteManualItem: vi.fn() }));
vi.mock('../api/shoppingExclusions', () => ({
  getServerExclusions: vi.fn(async () => []),
  syncServerExclusions: vi.fn(async () => undefined),
}));
vi.mock('../components/AuthProvider', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B', role: 'ADMIN' },
    isAdmin: true, loading: false, profileError: false, refresh: vi.fn(), logout: vi.fn(),
  }),
}));
vi.mock('../utils/tripLoader', () => ({
  loadTripBundle: vi.fn(async () => ({
    trip: {
      id: '37', userId: 'u1', name: 'AGENT TEST', startDate: '2026-07-10', endDate: '2026-07-11',
      defaultPeople: 2,
      menuApproved: server.menuApproved,
      shoppingApproved: server.shoppingApproved,
      days: [],
    },
    recipes: [], tripRecipes: [], prices: [], tripEdits: [],
    manualItems: [], products: [], serverOverrides: {}, shoppingEstimate: undefined,
  })),
}));

/** Наблюдаемая страница: стадия, флаги с сервера и кнопки перехода. */
function Probe() {
  const d = useTripDetail();
  return (
    <div>
      <span data-testid="stage">{d.activeTab}</span>
      <span data-testid="loading">{String(d.loading)}</span>
      <span data-testid="menu-approved">{String(d.trip?.menuApproved ?? false)}</span>
      <span data-testid="shopping-approved">{String(d.trip?.shoppingApproved ?? false)}</span>
      <button type="button" data-testid="to-menu" onClick={() => d.setActiveTab('menu')}>Меню</button>
      <button type="button" data-testid="to-shopping" onClick={() => d.setActiveTab('shopping')}>Состав</button>
      <button type="button" data-testid="to-store" onClick={() => d.setActiveTab('store')}>Магазин</button>
      <button type="button" data-testid="to-checks" onClick={() => d.setActiveTab('checks')}>Чеки</button>
      <button type="button" data-testid="reload" onClick={() => void d.reloadInBackground()}>Обновить</button>
    </div>
  );
}

const stage = () => screen.getByTestId('stage').textContent;
const menuApproved = () => screen.getByTestId('menu-approved').textContent;
const shoppingApproved = () => screen.getByTestId('shopping-approved').textContent;
const posts = () => vi.mocked(api.post).mock.calls.map(([url]) => url);
const approvalPosts = () => posts().filter((u) => u.endsWith('-approval'));

function renderTrip(start = '/trips/37?stage=menu') {
  return render(
    <MemoryRouter initialEntries={[start]}>
      <ToastProvider>
        <Routes>
          <Route path="/trips/:id" element={<Probe />} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

async function ready(start?: string) {
  renderTrip(start);
  // поход загружен (не только первый рендер: `?? false` показывал флаги сразу)
  await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
}

describe('useTripDetail — переход = подтверждение (k1647, срез 2)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    server.menuApproved = false;
    server.shoppingApproved = false;
  });

  it('переход вперёд ставит подтверждение сам — без диалога', async () => {
    await ready();
    expect(menuApproved()).toBe('false');

    fireEvent.click(screen.getByTestId('to-shopping'));

    await waitFor(() => expect(stage()).toBe('shopping'));
    await waitFor(() => expect(menuApproved()).toBe('true'));
    expect(approvalPosts()).toEqual(['/trips/37/menu-approval']);
    // диалогов подтверждения нет вовсе
    expect(screen.queryByText('Утвердить меню?')).toBeNull();
    expect(screen.queryByText('Утвердить состав?')).toBeNull();
    expect(screen.queryByTestId('confirm-yes')).toBeNull();
  });

  it('переход назад подтверждение не снимает и запросов не делает', async () => {
    await ready();
    fireEvent.click(screen.getByTestId('to-shopping'));
    await waitFor(() => expect(menuApproved()).toBe('true'));

    fireEvent.click(screen.getByTestId('to-menu'));

    await waitFor(() => expect(stage()).toBe('menu'));
    expect(menuApproved()).toBe('true');
    expect(approvalPosts()).toEqual(['/trips/37/menu-approval']); // только прямой переход
  });

  it('следующий переход вперёд подтверждает закупку', async () => {
    await ready('/trips/37?stage=shopping');
    await waitFor(() => expect(stage()).toBe('shopping'));

    fireEvent.click(screen.getByTestId('to-store'));

    await waitFor(() => expect(shoppingApproved()).toBe('true'));
    await waitFor(() => expect(stage()).toBe('store'));
    expect(approvalPosts()).toContain('/trips/37/shopping-approval');
  });

  it('правка сбрасывает флаг, повторный переход ставит его снова', async () => {
    await ready();
    fireEvent.click(screen.getByTestId('to-shopping'));
    await waitFor(() => expect(menuApproved()).toBe('true'));

    // k1681: правка меню на сервере снимает подтверждение — перечитываем поход
    server.menuApproved = false;
    fireEvent.click(screen.getByTestId('reload'));
    await waitFor(() => expect(menuApproved()).toBe('false'));

    fireEvent.click(screen.getByTestId('to-store'));

    await waitFor(() => expect(menuApproved()).toBe('true'));
    // после сброса прыжок ②→③ ставит оба флага: меню и закупку
    expect(approvalPosts()).toEqual([
      '/trips/37/menu-approval',
      '/trips/37/menu-approval',
      '/trips/37/shopping-approval',
    ]);
  });

  it('прыжок с ① на ④ подтверждает обе стадии', async () => {
    await ready();

    fireEvent.click(screen.getByTestId('to-checks'));

    await waitFor(() => expect(stage()).toBe('checks'));
    await waitFor(() => expect(shoppingApproved()).toBe('true'));
    expect(menuApproved()).toBe('true');
    expect(approvalPosts()).toEqual(['/trips/37/menu-approval', '/trips/37/shopping-approval']);
  });

  /**
   * P2 (ревью k1647): перечитка после правки упала (502 Vite-прокси) — локально
   * остался старый `true`, сервер флаг уже снял. Переход вперёд ОБЯЗАН всё равно
   * отправить POST, иначе «Чеки» остаются запертыми.
   */
  it('сбой перечитки после правки: переход вперёд всё равно подтверждает', async () => {
    await ready();
    fireEvent.click(screen.getByTestId('to-shopping'));
    await waitFor(() => expect(menuApproved()).toBe('true'));

    // правка сняла флаг на сервере, а фоновая перечитка «упала»
    server.menuApproved = false;
    vi.mocked(loadTripBundle).mockRejectedValueOnce(Object.assign(new Error('502'), { status: 502 }));
    fireEvent.click(screen.getByTestId('reload'));
    // локально флаг всё ещё true — именно это раньше усыпляло postApproval
    await waitFor(() => expect(menuApproved()).toBe('true'));

    fireEvent.click(screen.getByTestId('to-store'));

    await waitFor(() => expect(menuApproved()).toBe('true'));
    expect(approvalPosts().filter((u) => u.endsWith('/menu-approval'))).toHaveLength(2);
    expect(server.menuApproved).toBe(true);
  });
});
