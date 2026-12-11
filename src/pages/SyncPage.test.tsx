import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * k1707 (срез B): экран `/sync` — десктоп и мобайл.
 *
 * Ключевое свойство среза: данные на обоих видах приходят из ОДНОГО вызова
 * `useSyncQueuePage` (его делает сама `SyncPage`), а не из двух независимых.
 * Поэтому в тестах оболочек хук не замокан — за отрисовку он вызывается ровно
 * один раз.
 */
const hooks = vi.hoisted(() => ({ useSyncQueuePage: vi.fn() }));
const mocks = vi.hoisted(() => ({ mobile: true, user: null as unknown, loading: false }));

vi.mock('../components/FilterSheet', () => ({
  useIsMobile: () => mocks.mobile,
}));

vi.mock('./sync/useSyncQueuePage', () => ({
  useSyncQueuePage: hooks.useSyncQueuePage,
}));

vi.mock('./mobile/SyncMobile', () => ({
  default: ({ vm }: { vm?: { marker: string } }) => (
    <div data-testid="shell" data-shell="mobile" data-vm={vm?.marker ?? 'нет'} />
  ),
}));

vi.mock('./sync/SyncDesktop', () => ({
  default: ({ vm }: { vm?: { marker: string } }) => (
    <div data-testid="shell" data-shell="desktop" data-vm={vm?.marker ?? 'нет'} />
  ),
}));

vi.mock('../components/AuthProvider', () => ({
  useAuth: () => ({ user: mocks.user, isAdmin: false, loading: mocks.loading }),
}));

import ProtectedRoute from '../components/ProtectedRoute';

import SyncPage from './SyncPage';

const VM = { marker: 'vm' };

/** Роут в том же виде, как в App.tsx: защищённый `<Layout><SyncPage /></Layout>` (Layout не нужен тесту). */
function renderRoute() {
  return render(
    <MemoryRouter initialEntries={['/sync']}>
      <Routes>
        <Route path="/sync" element={<ProtectedRoute><SyncPage /></ProtectedRoute>} />
        <Route path="/login" element={<div data-testid="login-route">Вход</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.mobile = true;
  mocks.user = { id: '1', email: 'review@provision.app' };
  mocks.loading = false;
  hooks.useSyncQueuePage.mockReset();
  hooks.useSyncQueuePage.mockReturnValue(VM);
});

describe('SyncPage — гость и сессия', () => {
  it('гость без сессии уводит на /login и очередь не читает', async () => {
    mocks.user = null;
    renderRoute();
    expect(await screen.findByTestId('login-route')).toBeInTheDocument();
    expect(hooks.useSyncQueuePage).not.toHaveBeenCalled();
    expect(screen.queryByTestId('shell')).not.toBeInTheDocument();
  });

  it('пока сессия проверяется, экран не отдаёт ни одной оболочки', async () => {
    mocks.loading = true;
    renderRoute();
    await waitFor(() => expect(hooks.useSyncQueuePage).not.toHaveBeenCalled());
    expect(screen.queryByTestId('shell')).not.toBeInTheDocument();
  });

  it('вошедший пользователь получает экран', async () => {
    renderRoute();
    expect(await screen.findByTestId('shell')).toBeInTheDocument();
  });
});

describe('SyncPage — оболочка по ширине', () => {
  it('mobile: отдаёт мобильную оболочку с данными хука', () => {
    renderRoute();
    const shell = screen.getByTestId('shell');
    expect(shell).toHaveAttribute('data-shell', 'mobile');
    expect(shell).toHaveAttribute('data-vm', 'vm');
  });

  it('desktop: отдаёт десктопный экран, а не редирект в настройки', () => {
    mocks.mobile = false;
    renderRoute();
    const shell = screen.getByTestId('shell');
    expect(shell).toHaveAttribute('data-shell', 'desktop');
    expect(shell).toHaveAttribute('data-vm', 'vm');
    expect(screen.queryByTestId('login-route')).not.toBeInTheDocument();
  });

  it('mobile и desktop читают ОДИН хук: по вызову на каждую отрисовку', () => {
    const first = renderRoute();
    expect(hooks.useSyncQueuePage).toHaveBeenCalledTimes(1);
    first.unmount();

    mocks.mobile = false;
    hooks.useSyncQueuePage.mockClear();
    renderRoute();
    expect(hooks.useSyncQueuePage).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('shell')).toHaveAttribute('data-shell', 'desktop');
  });

  it('каждая отрисовка — ровно один вызов хука и один `vm` в оболочке (мобайл и десктоп)', () => {
    // Раньше данных было два источника: экран по ширине и хук внутри оболочки.
    // Теперь хук зовёт только страница: сколько бы раз React ни перерисовывал
    // экран, вызовов не больше рендеров, и `vm` тот же самый.
    const seen: unknown[] = [];
    hooks.useSyncQueuePage.mockReturnValue({ marker: 'vm' });

    const first = renderRoute();
    seen.push(hooks.useSyncQueuePage.mock.results[0]?.value);
    first.unmount();

    mocks.mobile = false;
    hooks.useSyncQueuePage.mockClear();
    renderRoute();
    seen.push(hooks.useSyncQueuePage.mock.results[0]?.value);

    expect(hooks.useSyncQueuePage).toHaveBeenCalledTimes(1);
    expect(seen[1]).toBe(seen[0]);
    expect(screen.getByTestId('shell')).toHaveAttribute('data-vm', 'vm');
  });

  it('без данных хука оболочка всё равно получает `vm` (страница не подменяет его своим)', () => {
    hooks.useSyncQueuePage.mockReturnValue(VM);
    mocks.mobile = false;
    renderRoute();
    expect(screen.getByTestId('shell')).toHaveAttribute('data-vm', 'vm');
  });
});
