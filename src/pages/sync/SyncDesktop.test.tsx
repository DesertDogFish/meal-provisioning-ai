import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { HeroModel, JournalEntry, QueueRow } from './syncQueueModel';
import SyncDesktop from './SyncDesktop';

/** k1707 (срез B): десктопный `/sync` — `provisions/design-lab/sync-web.html:29-65`. */

const hooks = vi.hoisted(() => ({ useSyncQueuePage: vi.fn() }));

vi.mock('./useSyncQueuePage', () => ({ useSyncQueuePage: hooks.useSyncQueuePage }));

const HERO_EMPTY: HeroModel = {
  state: 'empty',
  tone: 'ok',
  icon: 'check',
  title: 'Всё отправлено',
  sub: 'Очередь пуста — всё на сервере.',
  action: { kind: 'text', label: 'Проверить снова', act: 'check' },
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

const ENTRY: JournalEntry = { id: 'j1', time: '12:40', out: 'sent', text: 'Обед · 12 дек', detail: 'Отправлено: 1' };

function vm(over: Record<string, unknown> = {}) {
  return {
    navigate: vi.fn(),
    online: true,
    sync: { syncing: false },
    syncSettings: { enabled: true, intervalMin: 5 },
    groups: { stuck: [], pending: [] },
    hero: HERO_EMPTY,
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

function renderDesktop(over: Record<string, unknown> = {}) {
  const v = vm(over);
  hooks.useSyncQueuePage.mockReturnValue(v);
  render(
    <MemoryRouter>
      <SyncDesktop vm={v as never} />
    </MemoryRouter>,
  );
  return v;
}

beforeEach(() => { hooks.useSyncQueuePage.mockReset(); });

describe('SyncDesktop — шапка страницы', () => {
  it('h1 «Синхронизация» и подзаголовок «Очередь и журнал» дословно как в макете', () => {
    renderDesktop();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Синхронизация$/);
    expect(screen.getByText('Очередь и журнал')).toBeInTheDocument();
    expect(screen.getByTestId('sync-page-head')).toBeInTheDocument();
  });

  it('ссылка «Настройки» ведёт на /settings?sec=offline (макет: sync-web.html:35)', () => {
    renderDesktop();
    expect(screen.getByTestId('sync-settings-link')).toHaveAttribute('href', '/settings?sec=offline');
    expect(screen.getByTestId('sync-settings-link')).toHaveTextContent('Настройки');
  });

  it('на широком экране это экран, а не редирект: маркер sync-desktop на месте', () => {
    renderDesktop();
    expect(screen.getByTestId('sync-desktop')).toBeInTheDocument();
  });
});

describe('SyncDesktop — тот же контент, что на мобайле', () => {
  it('страница помечена desktop, hero/журнал/помощь на месте', () => {
    renderDesktop();
    expect(screen.getByTestId('sync-page')).toHaveAttribute('data-view', 'desktop');
    expect(screen.getByTestId('sync-hero-title')).toHaveTextContent('Всё отправлено');
    expect(screen.getByTestId('sync-journal')).toBeInTheDocument();
    expect(screen.getByText('Что происходит само')).toBeInTheDocument();
  });

  it('пустая очередь — sync-empty, строк нет', () => {
    renderDesktop();
    expect(screen.getByTestId('sync-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('sync-row-q1')).not.toBeInTheDocument();
  });

  it('с очередью — та же строка и её действия, что на мобайле', () => {
    renderDesktop({ groups: { stuck: [], pending: [ROW] }, hero: { ...HERO_EMPTY, state: 'pendingOnly' } });
    expect(screen.getByTestId('sync-row-q1')).toBeInTheDocument();
    expect(screen.getByTestId('sync-row-toggle-q1')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('sync-empty')).not.toBeInTheDocument();
  });

  it('журнал открыт флагом хука и показывает записи', () => {
    renderDesktop({ journal: [ENTRY], journalOpen: true });
    expect(screen.getByTestId('sync-journal-toggle')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Обед · 12 дек')).toBeInTheDocument();
  });

  it('ошибка чтения очереди — плашка с рабочей «Повторить»', () => {
    const v = renderDesktop({ error: 'Не удалось прочитать очередь синхронизации.' });
    expect(screen.getByTestId('sync-error')).toBeInTheDocument();
    screen.getByTestId('sync-error-retry').click();
    expect(v.reloadPage).toHaveBeenCalledTimes(1);
  });
});
