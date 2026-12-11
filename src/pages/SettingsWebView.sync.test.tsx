/// <reference types="vitest/globals" />
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';

import SettingsWebView from './SettingsWebView';
import type { useSettingsPage } from './useSettingsPage';

type Vm = ReturnType<typeof useSettingsPage>;

const sync = {
  syncing: false,
  pending: 4,
  lastRunAt: null,
  lastSent: 0,
  lastFailed: 0,
  lastDropped: 0,
  lastOutcome: null,
  stuckCount: 0,
  authWaiting: 0,
  currentItemId: null,
  runTotal: 0,
  runDone: 0,
  nextRunAt: null,
};

/** Минимальный vm: экран рисует только секцию «Офлайн и данные». */
function makeVm(overrides: Partial<Record<string, unknown>> = {}): Vm {
  return {
    SECTIONS: [{ id: 'offline', label: 'Офлайн и данные' }],
    section: 'offline',
    sectionTitle: 'Офлайн и данные',
    selectSection: vi.fn(),
    isMobile: false,
    profileError: null,
    loading: false,
    displayName: 'Иван',
    user: { email: 'ivan@example.com' },
    name: 'Иван',
    setName: vi.fn(),
    saveName: vi.fn(),
    nameError: '',
    passwordOpen: false,
    setPasswordOpen: vi.fn(),
    openPassword: vi.fn(),
    savePassword: vi.fn(),
    passwordForm: { current: '', next: '', repeat: '' },
    setPasswordForm: vi.fn(),
    passwordError: '',
    savingPassword: false,
    handleLogout: vi.fn(),
    theme: 'dark',
    applyThemeChoice: vi.fn(),
    THEMES: [],
    font: 'm',
    setFont: vi.fn(),
    unit: 'KG',
    setUnit: vi.fn(),
    prices: 'auto',
    setPrices: vi.fn(),
    online: true,
    sync,
    syncSettings: { enabled: true, intervalMin: 15 },
    setSyncSettings: vi.fn(),
    SYNC_INTERVALS_MIN: [5, 15],
    clearCache: vi.fn(),
    dialog: null,
    FONTS: [],
    UNITS: [],
    PASSWORD_MIN_LENGTH: 8,
    showSuccess: vi.fn(),
    setCookFont: vi.fn(),
    setDefaultUnit: vi.fn(),
    setPricesMode: vi.fn(),
    runSync: vi.fn(),
    ...overrides,
  } as unknown as Vm;
}

describe('SettingsWebView — точка входа «Очередь синхронизации» (k1707, срез C)', () => {
  it('ведёт на /sync и показывает счётчик ожидающих', () => {
    render(<MemoryRouter><SettingsWebView vm={makeVm()} /></MemoryRouter>);
    expect(screen.getByTestId('settings-sync-queue')).toHaveAttribute('href', '/sync');
    expect(screen.getByTestId('settings-sync-state')).toHaveTextContent('4 ждут отправки');
  });

  it('офлайн: подпись честно говорит про офлайн', () => {
    render(<MemoryRouter><SettingsWebView vm={makeVm({ online: false })} /></MemoryRouter>);
    expect(screen.getByTestId('settings-sync-state')).toHaveTextContent('Офлайн');
  });
});
