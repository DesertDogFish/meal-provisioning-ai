import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
/**
 * Граница доступа: /design-system — только ADMIN.
 *
 * 05.12.2026: внутренняя страница дизайн-системы была открыта всем. Защита —
 * ТОТ ЖЕ механизм, что у /products, /integrations, /resolution:
 * <ProtectedRoute adminOnly> + useAuth().isAdmin. Своего guard-а нет.
 *
 * Тест рендерит маршрут из ТОЙ ЖЕ фабрики (src/routes/protectedDesignRoute.tsx),
 * что и App.tsx. Копия маршрута внутри теста проверяла бы саму себя — проверено:
 * с переписанным guard-ом тест оставался зелёным при снятой защите в App.tsx.
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { clearTokens } from '../db/authStorage';
import { AuthProvider } from '../components/AuthProvider';
import { protectedDesignRoute } from '../routes/protectedDesignRoute';

const getMock = vi.fn();
vi.mock('../api/client', () => ({
  api: {
    get: (...args: unknown[]) => getMock(...args),
    post: vi.fn().mockResolvedValue(null),
    onSessionLost: () => () => {},
  },
}));

import DesignSystemPage from './DesignSystemPage';

const ADMIN = { id: 'u1', email: 'admin@provision.app', firstName: 'A', lastName: 'B', role: 'ADMIN' };
const USER = { id: 'u2', email: 'user@provision.app', firstName: 'U', lastName: 'S', role: 'USER' };

/** Текущий путь — видно, куда ProtectedRoute увёл не-админа. */
function PathProbe() {
  const { pathname } = useLocation();
  return <span data-testid="probe-path">{pathname}</span>;
}

/** Дерево как в App.tsx: маршрут /design-system из общей фабрики. */
function renderAppRoutes() {
  return render(
    <MemoryRouter initialEntries={['/design-system']}>
      <AuthProvider>
        <PathProbe />
        <Routes>
          <Route path="/design-system" element={protectedDesignRoute(<DesignSystemPage />)} />
          <Route path="/trips" element={<div>Походы (канон)</div>} />
          <Route path="/login" element={<div>Вход</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  // cleanup-п.7: AuthProvider идёт в /auth/me только при наличии токена
  localStorage.setItem('accessToken', 'mock-access-token-1');
  // Без сброса Dexie-профиль от прошлого теста перебивает мок /auth/me,
  // и роль ADMIN не применяется (паттерн RecipesPage.test.tsx).
  await clearTokens();
});

describe('DesignSystemPage — доступ только для ADMIN', () => {
  it('ADMIN видит содержимое дизайн-системы', async () => {
    getMock.mockImplementation((path: string) => Promise.resolve(path === '/auth/me' ? ADMIN : {}));

    renderAppRoutes();

    expect(await screen.findByRole('heading', { name: 'Дизайн-система «Провиант»' })).toBeTruthy();
    // Секции на месте — это не пустая заглушка.
    expect(screen.getByRole('heading', { name: 'Типографика' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Кнопки' })).toBeTruthy();
    expect(screen.getByTestId('probe-path').textContent).toBe('/design-system');
  });

  it('не-админ содержимое не видит — уводится на /trips (как /products, /integrations)', async () => {
    getMock.mockImplementation((path: string) => Promise.resolve(path === '/auth/me' ? USER : {}));

    renderAppRoutes();

    expect(await screen.findByText('Походы (канон)')).toBeTruthy();
    expect(screen.getByTestId('probe-path').textContent).toBe('/trips');
    expect(screen.queryByRole('heading', { name: 'Дизайн-система «Провиант»' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Кнопки' })).toBeNull();
  });

  it('без сессии — на /login (общий ProtectedRoute, не своя защита)', async () => {
    localStorage.clear(); // токена нет → AuthProvider не зовёт /auth/me
    renderAppRoutes();

    expect(await screen.findByText('Вход')).toBeTruthy();
    expect(screen.getByTestId('probe-path').textContent).toBe('/login');
    expect(screen.queryByRole('heading', { name: 'Дизайн-система «Провиант»' })).toBeNull();
  });
});
