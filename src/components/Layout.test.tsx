/// <reference types="vitest/globals" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { openAppDrawer } from '../ui/drawerBus';
import { api } from '../api/client';

import Layout from './Layout';
import { ToastProvider } from './ToastProvider';
import { AuthProvider } from './AuthProvider'; // cleanup-п.7: профиль из контекста

vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
    getMode: () => 'mock',
    onSessionLost: vi.fn(() => () => {}), // cleanup-п.7: подписка AuthProvider
  },
}));

vi.mock('../api/watchdog', () => ({
  startWatchdog: vi.fn(),
  stopWatchdog: vi.fn(),
  onWatchdogChange: vi.fn(() => () => {}),
}));

// k1707 (срез C): статус точки у знака берётся из SyncManager + NetworkMonitor.
const syncMocks = vi.hoisted(() => {
  const initial = {
    syncing: false,
    pending: 0,
    lastRunAt: null as number | null,
    lastSent: 0,
    lastFailed: 0,
    lastDropped: 0,
    lastOutcome: null as string | null,
    stuckCount: 0,
    authWaiting: 0,
    currentItemId: null as string | null,
    runTotal: 0,
    runDone: 0,
    nextRunAt: null as number | null,
  };
  const state = { ...initial };
  const syncListeners: Array<(s: unknown) => void> = [];
  const netListeners: Array<(online: boolean) => void> = [];
  const net = { online: true };
  return { initial, state, syncListeners, netListeners, net };
});

vi.mock('../sync/SyncManager', () => ({
  syncManager: {
    getState: () => syncMocks.state,
    subscribe: (cb: (s: unknown) => void) => {
      syncMocks.syncListeners.push(cb);
      return () => {
        const i = syncMocks.syncListeners.indexOf(cb);
        if (i >= 0) syncMocks.syncListeners.splice(i, 1);
      };
    },
    refreshPending: async () => syncMocks.state.pending,
  },
}));

vi.mock('../sync/NetworkMonitor', () => ({
  networkMonitor: {
    isOnline: () => syncMocks.net.online,
    subscribe: (cb: (online: boolean) => void) => {
      syncMocks.netListeners.push(cb);
      return () => {
        const i = syncMocks.netListeners.indexOf(cb);
        if (i >= 0) syncMocks.netListeners.splice(i, 1);
      };
    },
  },
}));

/**
 * Fix-8 (п.3): «когда я говорил оторвать от центра, я имел ввиду не только
 * контент, но и левую панель тоже» — сайдбар и контент образуют ЕДИНУЮ
 * центрированную оболочку .app-frame (max-width, margin auto): на широких
 * экранах вся «полоса» приложения (панель + контент) оторвана от краёв
 * вьюпорта, а не только контент внутри области справа от панели.
 */
function renderLayout() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <ToastProvider>
          <Layout>
            <div data-testid="page-content">Контент страницы</div>
          </Layout>
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

/** /auth/me во всех тестах Layout отвечает одним и тем же пользователем. */
function mockApiUser() {
  vi.mocked(api.get).mockResolvedValue({
    id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B', role: 'ADMIN',
  } as never);
}

describe('Layout — единая центрированная оболочка (Fix-8 п.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiUser();
  });

  it('сайдбар и контент обёрнуты общим .app-frame', async () => {
    const { baseElement } = renderLayout();
    const frame = baseElement.querySelector('.app-frame');
    expect(frame).toBeTruthy();
    const aside = frame!.querySelector('aside');
    const main = frame!.querySelector('main');
    expect(aside).toBeTruthy();
    expect(main).toBeTruthy();
    // контент страницы — внутри той же оболочки
    expect(main!.textContent).toContain('Контент страницы');
  });

  it('навигация и контент — внутри одного фрейма (панель не «прибита» к вьюпорту отдельно)', async () => {
    const { baseElement } = renderLayout();
    const frame = baseElement.querySelector('.app-frame')!;
    const nav = frame.querySelector('nav');
    expect(nav).toBeTruthy();
    expect(frame.contains(baseElement.querySelector('main'))).toBe(true);
  });
});

/**
 * Подзадачи 9/10 (plans/done/2026-10-29-ui-nowrap-and-mobile.md): мобильный drawer —
 * открывается гамбургером, закрывается кликом по затемнению и по Esc, пока открыт —
 * фон не скроллится, фокус возвращается на гамбургер.
 */
describe('Layout — мобильный drawer (подзадача 9)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiUser();
  });

  // UX-список владельца п.13: мобильное верхнее табло убрано, меню открывают кнопки
  // в шапках страниц — они дёргают шину openAppDrawer(), Layout слушает.
  it('шина openAppDrawer открывает drawer, затемнение закрывает', () => {
    const { baseElement } = renderLayout();
    const aside = baseElement.querySelector('aside.app-drawer') as HTMLElement;
    expect(aside.className).not.toContain('app-drawer--open');
    expect(screen.queryByTestId('drawer-overlay')).toBeNull();

    act(() => openAppDrawer());
    expect(aside.className).toContain('app-drawer--open');
    expect(screen.getByTestId('drawer-overlay')).toBeTruthy();
    // фон заблокирован, пока drawer открыт
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.click(screen.getByTestId('drawer-overlay'));
    expect(aside.className).not.toContain('app-drawer--open');
    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('Esc закрывает drawer и возвращает фокус на кнопку, которая его открыла', () => {
    renderLayout();
    const opener = document.createElement('button');
    opener.textContent = 'Открыть меню навигации';
    document.body.appendChild(opener);
    opener.focus();
    act(() => openAppDrawer());
    expect(screen.getByTestId('drawer-overlay')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('drawer-overlay')).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(document.body.style.overflow).not.toBe('hidden');
    opener.remove();
  });

  it('у контента есть оболочка .app-shell, а мобильного табло .app-topbar больше нет', () => {
    const { baseElement } = renderLayout();
    expect(baseElement.querySelector('.app-shell')).toBeTruthy();
    // п.13: табло с гамбургером и сменой темы удалено — кнопка меню живёт в шапках страниц
    expect(baseElement.querySelector('header.app-topbar')).toBeNull();
  });

  it('бейджа режима API и блока синка в сайдбаре нет (k1132)', () => {
    const { baseElement } = renderLayout();
    const aside = baseElement.querySelector('aside.app-drawer') as HTMLElement;
    expect(aside.querySelector('.api-badge')).toBeNull();
    expect(aside.textContent).not.toContain('Синхронизировать');
  });
});

/**
 * k1707 (срез C): у знака «Провиант» точка статуса синхронизации — 6 состояний
 * макета (sync.js:345-366), title у контейнера, сама точка aria-hidden.
 */
describe('Layout — статусный знак синхронизации (k1707)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiUser();
    Object.assign(syncMocks.state, syncMocks.initial);
    syncMocks.syncListeners.length = 0;
    syncMocks.netListeners.length = 0;
    syncMocks.net.online = true;
  });

  const cases: Array<[string, Partial<typeof syncMocks.state>, boolean, string]> = [
    ['online', {}, true, 'Синхронизация: всё отправлено'],
    ['pending', { pending: 2 }, true, 'Синхронизация: правки ждут отправки'],
    ['syncing', { syncing: true }, true, 'Синхронизация: идёт отправка'],
    ['offline', {}, false, 'Синхронизация: нет связи'],
    ['error', { stuckCount: 1 }, true, 'Синхронизация: есть проблемы'],
    ['auth', { authWaiting: 1 }, true, 'Синхронизация: нужен вход'],
  ];

  it.each(cases)('статус %s: data-sync-status, title, aria-hidden', (expected, patch, online, title) => {
    Object.assign(syncMocks.state, patch);
    syncMocks.net.online = online;
    renderLayout();
    const dot = screen.getByTestId('sync-brand-status');
    const holder = dot.closest('[data-sync-status]') as HTMLElement;
    expect(holder).toHaveAttribute('data-sync-status', expected);
    expect(holder).toHaveAttribute('title', title);
    expect(dot).toHaveAttribute('aria-hidden', 'true');
  });

  it.each(['dark', 'light'])('точка остаётся в теме %s', (theme) => {
    document.documentElement.dataset.theme = theme;
    renderLayout();
    expect(screen.getByTestId('sync-brand-status')).toBeInTheDocument();
    delete document.documentElement.dataset.theme;
  });

  it('CSS точки: 6 статусов, reduced-motion, без hex', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/sidebar-shell.css'), 'utf8');
    for (const status of ['online', 'pending', 'syncing', 'offline', 'error', 'auth']) {
      expect(css).toContain(`[data-sync-status="${status}"]`);
    }
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('цвет точки меняется по статусу: у каждого свой токен, не «всегда зелёный»', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/sidebar-shell.css'), 'utf8');
    // Соответствие из дизайн-пака (components.md 19.4): success / warning /
    // accent + пульс / text-3 / danger + кольцо / warning + кольцо.
    const expected: Record<string, string> = {
      online: '--success',
      pending: '--warning',
      syncing: '--accent',
      offline: '--text-3',
      error: '--danger',
      auth: '--warning',
    };
    for (const [status, tokenVar] of Object.entries(expected)) {
      const at = css.indexOf(`[data-sync-status="${status}"]`);
      expect(at, status).toBeGreaterThanOrEqual(0);
      expect(css.slice(at, at + 240), status).toContain(`var(${tokenVar})`);
    }
    // Не все статусы одинаковы: зелёный — только у online.
    const tokens = new Set(Object.values(expected));
    expect(tokens.size).toBeGreaterThanOrEqual(4);
  });
});

