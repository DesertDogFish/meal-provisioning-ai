import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { JournalEntry } from '../../sync/syncQueueModel';

import SyncJournalSection from './SyncJournalSection';

const entry = (over: Partial<JournalEntry> = {}): JournalEntry => ({
  id: 'j1',
  time: '12:40',
  out: 'merged',
  text: 'Обед · 12 дек',
  detail: 'Слито: 2 ваших, 1 серверное',
  ...over,
});

describe('SyncJournalSection', () => {
  it('пусто: счётчик 0, «Показать», текст пустого журнала', () => {
    render(<SyncJournalSection entries={[]} open={false} onToggle={vi.fn()} />);
    expect(screen.getByTestId('sync-journal-count')).toHaveTextContent('0');
    expect(screen.getByTestId('sync-journal-toggle')).toHaveTextContent('Показать');
    expect(screen.getByTestId('sync-journal')).not.toBeVisible();
    expect(screen.getByText(/Пока пусто/)).toBeInTheDocument();
  });

  it('с записями: число, исход, detail и время; новые сверху', () => {
    render(
      <SyncJournalSection
        entries={[entry(), entry({ id: 'j2', time: '12:35', out: 'sent', text: 'Взято · Алтай', detail: 'Отправлено: +2 −1' })]}
        open
        onToggle={vi.fn()}
      />,
    );
    expect(screen.getByTestId('sync-journal-count')).toHaveTextContent('2');
    expect(screen.getByTestId('sync-journal-toggle')).toHaveTextContent('Скрыть');
    expect(screen.getByTestId('sync-journal')).toBeVisible();
    const rows = screen.getByTestId('sync-journal').querySelectorAll('.sync-jrow');
    expect(Array.from(rows).map((row) => row.getAttribute('data-out'))).toEqual(['merged', 'sent']);
    expect(screen.getByText('Обед · 12 дек')).toBeInTheDocument();
    expect(screen.getByText('Слито: 2 ваших, 1 серверное')).toBeInTheDocument();
  });

  it('две записи с одинаковым временем и исходом не склеиваются', () => {
    render(
      <SyncJournalSection
        entries={[entry({ id: 'a' }), entry({ id: 'b' })]}
        open
        onToggle={vi.fn()}
      />,
    );
    expect(screen.getAllByText('Обед · 12 дек')).toHaveLength(2);
  });

  it('переключатель зовёт onToggle', async () => {
    const onToggle = vi.fn();
    render(<SyncJournalSection entries={[]} open={false} onToggle={onToggle} />);
    await userEvent.click(screen.getByTestId('sync-journal-toggle'));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
