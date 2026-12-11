import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { HeroModel, JournalEntry, QueueRow } from '../sync/syncQueueModel';

const mocks = vi.hoisted(() => ({ vm: {} as Record<string, unknown> }));

vi.mock('../sync/useSyncQueuePage', () => ({
  useSyncQueuePage: () => mocks.vm,
}));

import SyncMobile from './SyncMobile';

const HERO_EMPTY: HeroModel = {
  state: 'empty',
  tone: 'ok',
  icon: 'check',
  title: 'Всё отправлено',
  sub: 'Очередь пуста — всё на сервере.',
  action: { kind: 'text', label: 'Проверить снова', act: 'check' },
};

const HERO_PENDING: HeroModel = {
  state: 'pendingOnly',
  tone: 'warn',
  icon: 'refresh',
  title: 'Ждут отправки',
  sub: 'Сохранены на устройстве.',
  count: { pending: '1 ждут отправки' },
  action: { kind: 'primary', label: 'Синхронизировать', act: 'sync' },
};

const QUEUE_ROW: QueueRow = {
  id: 'q1',
  kind: 'pending',
  icon: 'calendar',
  title: 'Обед · 12 дек',
  right: '11:40',
  details: [{ n: 'Действие', v: 'изменение' }],
  actions: ['trip'],
  tripId: 't1',
};

const JOURNAL_ENTRY: JournalEntry = {
  id: 'j1',
  time: '12:40',
  out: 'sent',
  text: 'Обед · 12 дек',
  detail: 'Отправлено: 1',
};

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

// k1707 (срез B): оболочка больше не читает хук сама — данные приходят из
// `SyncPage` (`vm`). Тест передаёт тот же vm, что раньше возвращал мок хука.
function renderMobile() {
  render(<MemoryRouter><SyncMobile vm={mocks.vm as never} /></MemoryRouter>);
}

beforeEach(() => { mocks.vm = vm(); });

describe('SyncMobile · состояния экрана', () => {
  it('пустая очередь: sync-empty, hero и пустой журнал', () => {
    renderMobile();
    expect(screen.getByTestId('sync-empty')).toBeInTheDocument();
    expect(screen.getByTestId('sync-hero-title')).toHaveTextContent('Всё отправлено');
    expect(screen.getByTestId('sync-journal-count')).toHaveTextContent('0');
  });

  it('с данными: sync-empty нет, строка очереди и запись журнала есть', () => {
    mocks.vm = vm({
      groups: { stuck: [], pending: [QUEUE_ROW] },
      hero: HERO_PENDING,
      journal: [JOURNAL_ENTRY],
      journalOpen: true,
    });
    renderMobile();
    expect(screen.queryByTestId('sync-empty')).not.toBeInTheDocument();
    expect(screen.getByTestId('sync-row-q1')).toBeInTheDocument();
    expect(screen.getByText('Отправлено: 1')).toBeInTheDocument();
  });

  it('загрузка: видна плашка, экран не пустой', () => {
    mocks.vm = vm({ loading: true });
    renderMobile();
    expect(screen.getByTestId('sync-loading')).toHaveTextContent('Загружаем очередь…');
  });

  it('ошибка чтения: текст и рабочая кнопка «Повторить»', () => {
    const reloadPage = vi.fn();
    mocks.vm = vm({ error: 'Не удалось прочитать очередь синхронизации.', reloadPage });
    renderMobile();
    expect(screen.getByTestId('sync-error')).toHaveTextContent('Не удалось прочитать очередь');
    fireEvent.click(screen.getByTestId('sync-error-retry'));
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it('офлайн: hero без кнопки, подсказка макета', () => {
    mocks.vm = vm({
      online: false,
      hero: {
        state: 'offline',
        tone: 'warn',
        icon: 'cloudOff',
        title: 'Нет связи',
        sub: 'Правки сохранены на устройстве.',
        count: { pending: '2 ждут отправки' },
        hint: 'Сеть появится — отправим сами',
      },
    });
    renderMobile();
    expect(screen.getByText('Нет связи')).toBeInTheDocument();
    expect(screen.queryByTestId('sync-run')).not.toBeInTheDocument();
  });

  it('главная кнопка запускает синхронизацию', () => {
    const runSync = vi.fn();
    mocks.vm = vm({ hero: HERO_PENDING, runSync });
    renderMobile();
    fireEvent.click(screen.getByTestId('sync-run'));
    expect(runSync).toHaveBeenCalledTimes(1);
  });

  it('диалог снятия обёрнут контрактным sync-remove-confirm', () => {
    mocks.vm = vm({ dialog: <div>Снять правку?</div> });
    renderMobile();
    expect(screen.getByTestId('sync-remove-confirm')).toHaveTextContent('Снять правку?');
  });
});
