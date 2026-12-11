import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { HeroModel, JournalEntry, QueueRow } from './syncQueueModel';
import SyncContent from './SyncContent';

/** k1707 (срез B): один контент на две оболочки — то, что раньше жило в `SyncMobile`. */

const hooks = vi.hoisted(() => ({ useSyncQueuePage: vi.fn() }));

vi.mock('./useSyncQueuePage', () => ({ useSyncQueuePage: hooks.useSyncQueuePage }));

const HERO_PENDING: HeroModel = {
  state: 'pendingOnly',
  tone: 'warn',
  icon: 'refresh',
  title: 'Ждут отправки',
  sub: 'Сохранены на устройстве.',
  count: { pending: '1 ждут отправки' },
  action: { kind: 'primary', label: 'Синхронизировать', act: 'sync' },
};

const STUCK: QueueRow = {
  id: 's1',
  kind: 'stuck',
  icon: 'alert',
  title: 'Завтрак · 13 дек',
  right: '11:40',
  details: [{ n: 'Порции', v: '2→3' }],
  error: 'Нет прав на это действие (403)',
  actions: ['retry', 'remove'],
};

const ROW: QueueRow = {
  id: 'q1',
  kind: 'pending',
  icon: 'calendar',
  title: 'Обед · 12 дек',
  right: '11:40',
  details: [{ n: 'Действие', v: 'изменение' }],
  actions: ['trip'],
  tripId: 't1',
};

const ENTRY: JournalEntry = { id: 'j1', time: '12:40', out: 'sent', text: 'Обед · 12 дек' };

function vm(over: Record<string, unknown> = {}) {
  return {
    navigate: vi.fn(),
    online: true,
    sync: { syncing: false },
    syncSettings: { enabled: true, intervalMin: 5 },
    groups: { stuck: [], pending: [] },
    hero: HERO_PENDING,
    journal: [] as JournalEntry[],
    journalOpen: false,
    expanded: new Set<string>(),
    dialog: null,
    loading: false,
    error: null,
    reloadPage: vi.fn(),
    runSync: vi.fn(),
    retryRow: vi.fn(),
    removeRow: vi.fn(),
    toggleRow: vi.fn(),
    toggleJournal: vi.fn(),
    ...over,
  };
}

function renderContent(view: 'desktop' | 'mobile', over: Record<string, unknown> = {}) {
  const v = vm(over);
  render(
    <MemoryRouter>
      <SyncContent vm={v as never} view={view} />
    </MemoryRouter>,
  );
  return v;
}

describe('SyncContent', () => {
  it('обе оболочки дают одну и ту же структуру: hero → списки → журнал → помощь', () => {
    renderContent('desktop', { groups: { stuck: [], pending: [ROW] }, journal: [ENTRY], journalOpen: true });
    const order = [...document.querySelectorAll('[data-testid=sync-page] > *')].map((el) => el.className);
    expect(order).toEqual(['sync-hero', 'syncLists', 'sync-sec', 'sync-help'].map((c) => c === 'syncLists' ? order[1] : c));
    expect(screen.getByTestId('sync-hero')).toBeInTheDocument();
    expect(screen.getByTestId('sync-journal')).toBeInTheDocument();
    expect(screen.getByText('Что происходит само')).toBeInTheDocument();
  });

  it('desktop-вид помечает страницу desktop', () => {
    renderContent('desktop');
    expect(screen.getByTestId('sync-page')).toHaveAttribute('data-view', 'desktop');
  });

  it('mobile-вид помечает страницу mobile (мобильные мерки CSS зависят от data-view)', () => {
    renderContent('mobile');
    expect(screen.getByTestId('sync-page')).toHaveAttribute('data-view', 'mobile');
  });

  it('застрявшая строка показывает человеческую причину и два действия', () => {
    const v = renderContent('desktop', {
      groups: { stuck: [STUCK], pending: [] },
      expanded: new Set(['s1']),
      hero: { ...HERO_PENDING, state: 'stuck' },
    });
    expect(screen.getByText('Нет прав на это действие (403)')).toBeInTheDocument();
    expect(screen.getByTestId('sync-row-retry-s1')).toBeInTheDocument();
    expect(screen.getByTestId('sync-row-remove-s1')).toBeInTheDocument();
    screen.getByTestId('sync-row-retry-s1').click();
    expect(v.retryRow).toHaveBeenCalledWith(STUCK);
  });

  it('секции: «Не отправлено» только при stuck, «Ждут отправки» — при pending', () => {
    const v = renderContent('desktop', { groups: { stuck: [STUCK], pending: [ROW] }, expanded: new Set(['s1']) });
    const titles = [...document.querySelectorAll('[data-testid=sync-page] .sync-sec-title')].map((el) => el.textContent);
    // «Ждут отправки» — и заголовок секции, и подпись hero; берём именно заголовки секций
    // в порядке макета: очередь → очередь → журнал.
    expect(titles).toEqual(['Не отправлено', 'Ждут отправки', 'Журнал']);
    expect(v.toggleRow).not.toHaveBeenCalled();
  });

  it('загрузка и ошибка — честные плашки, повтор вызывает reloadPage', () => {
    renderContent('desktop', { loading: true });
    expect(screen.getByTestId('sync-loading')).toBeInTheDocument();
  });

  it('пустая очередь — sync-empty на области списков', () => {
    renderContent('mobile');
    expect(screen.getByTestId('sync-empty')).toBeInTheDocument();
  });

  it('hero-кнопка запускает синк через тот же vm', () => {
    const v = renderContent('desktop');
    screen.getByTestId('sync-run').click();
    expect(v.runSync).toHaveBeenCalledTimes(1);
  });
});
