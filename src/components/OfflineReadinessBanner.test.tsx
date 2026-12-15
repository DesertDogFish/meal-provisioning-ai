import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Задача offline-first-mobile, подзадача 8: баннер готовности офлайна.
 *
 * Три состояния из задачи: пусто / готово / устарело. Ложное «готово» опаснее
 * отсутствия баннера: человек идёт в магазин, доверяя старым цифрам.
 */
vi.mock('../offline/catalogSync', () => ({
  getSyncState: vi.fn(),
  syncCatalog: vi.fn(),
  // Фикс 04.12.2026: баннер подписывается на завершение синка каталога —
  // в моке нужна та же функция, иначе «No onCatalogSyncDone export is defined».
  onCatalogSyncDone: vi.fn(() => () => {}),
}));

vi.mock('../hooks/useOffline', () => ({
  useOffline: () => ({ online: false, offlineMode: true }),
}));

// Плашка не показывается до входа и на /login (найдено на живом устройстве).
// В тестах считаем пользователя авторизованным и путь — не логин.
vi.mock('./AuthProvider', () => ({
  useAuth: () => ({ user: { id: '1', email: 'a@b.c' }, isAdmin: false, loading: false }),
}));
vi.mock('react-router-dom', () => ({
  useLocation: () => ({ pathname: '/trips' }),
}));

import { getSyncState, type CatalogSyncState } from '../offline/catalogSync';

import OfflineReadinessBanner, { formatSyncedAt } from './OfflineReadinessBanner';

const state = (over: Partial<CatalogSyncState>): CatalogSyncState => ({
  status: 'ready', recipes: 0, products: 0, version: null, syncedAt: null, error: null, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('OfflineReadinessBanner', () => {
  it('пустая база → «данных нет», а не молчание', async () => {
    (getSyncState as any).mockResolvedValue(state({ recipes: 0, products: 0 }));
    render(<OfflineReadinessBanner />);

    const el = await screen.findByTestId('offline-readiness');
    expect(el.getAttribute('data-state')).toBe('empty');
    expect(el.textContent).toContain('нет');
  });

  it('свежий каталог в офлайне → «доступно N блюд»', async () => {
    (getSyncState as any).mockResolvedValue(state({
      recipes: 201, products: 204, syncedAt: new Date().toISOString(),
    }));
    render(<OfflineReadinessBanner />);

    const el = await screen.findByTestId('offline-readiness');
    expect(el.getAttribute('data-state')).toBe('ready');
    expect(el.textContent).toContain('201');
    expect(el.textContent).toContain('блюдо');
  });

  it('каталог старше суток → «данные могли устареть»', async () => {
    const old = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    (getSyncState as any).mockResolvedValue(state({ recipes: 10, syncedAt: old }));
    render(<OfflineReadinessBanner />);

    const el = await screen.findByTestId('offline-readiness');
    expect(el.getAttribute('data-state')).toBe('stale');
    expect(el.textContent).toContain('устареть');
  });

  it('склонение: 1 блюдо, 2 блюда, 5 блюд', async () => {
    for (const [n, word] of [[1, 'блюдо'], [2, 'блюда'], [5, 'блюд']] as const) {
      (getSyncState as any).mockResolvedValue(state({
        recipes: n, syncedAt: new Date().toISOString(),
      }));
      const { unmount } = render(<OfflineReadinessBanner />);
      const el = await screen.findByTestId('offline-readiness');
      expect(el.textContent).toContain(`${n} ${word}`);
      unmount();
    }
  });

  it('пустое состояние не предлагает «Обновить» (сеть недоступна)', async () => {
    (getSyncState as any).mockResolvedValue(state({ recipes: 0, products: 0 }));
    render(<OfflineReadinessBanner />);

    await screen.findByTestId('offline-readiness');
    // Кнопка есть только когда есть что обновлять и есть чем.
    expect(screen.queryByTestId('offline-update')).toBeNull();
  });
});

describe('OfflineReadinessBanner — дефекты, найденные на живом устройстве', () => {
  it('НЕ показывается до входа (иначе встречает на форме логина)', async () => {
    // Регрессия: плашка «Офлайн-данных нет» висела на экране логина, где
    // каталог скачать невозможно — /catalog/version отвечает 401 без токена.
    vi.doMock('./AuthProvider', () => ({
      useAuth: () => ({ user: null, isAdmin: false, loading: false }),
    }));
    vi.resetModules();
    const { default: Banner } = await import('./OfflineReadinessBanner');
    (getSyncState as any).mockResolvedValue(state({ recipes: 0, products: 0 }));

    render(<Banner />);
    expect(screen.queryByTestId('offline-readiness')).toBeNull();
    vi.doUnmock('./AuthProvider');
    vi.resetModules();
  });

  it('плашка вне потока: живёт в слое статусов, а не в разметке страницы (k3654)', async () => {
    (getSyncState as any).mockResolvedValue(state({ recipes: 0, products: 0 }));
    const { container } = render(<OfflineReadinessBanner />);

    const el = await screen.findByTestId('offline-readiness');
    // В потоке плашка сдвигала страницу при появлении/исчезновении (k3616: 67 px).
    expect(container.contains(el)).toBe(false);
    expect(document.getElementById('status-banners')?.contains(el)).toBe(true);
  });
});

describe('formatSyncedAt', () => {
  it('null → «никогда»', () => {
    expect(formatSyncedAt(null)).toBe('никогда');
  });

  it('битая дата → «никогда», а не «Invalid Date»', () => {
    expect(formatSyncedAt('не-дата')).toBe('никогда');
  });

  it('нормальная дата содержит день и время', () => {
    const s = formatSyncedAt('2026-12-04T14:30:00.000Z');
    expect(s).toMatch(/\d{1,2}/);
    expect(s).not.toBe('никогда');
  });
});
