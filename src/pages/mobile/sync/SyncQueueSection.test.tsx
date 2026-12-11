import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { QueueRow } from '../../sync/syncQueueModel';

import SyncQueueSection from './SyncQueueSection';

const row = (over: Partial<QueueRow> = {}): QueueRow => ({
  id: 'q1',
  kind: 'pending',
  icon: 'calendar',
  title: 'Обед · 12 дек',
  right: '11:40',
  details: [{ n: 'Действие', v: 'изменение' }, { n: 'Тип', v: 'Приём' }],
  tripId: 't1',
  actions: ['trip'],
  ...over,
});

function renderSection(rows: QueueRow[], expanded: string[] = [], handlers: {
  onToggle?: (id: string) => void;
  onRetry?: (row: QueueRow) => void;
  onRemove?: (row: QueueRow) => void;
} = {}) {
  const onToggle = handlers.onToggle ?? vi.fn();
  const onRetry = handlers.onRetry ?? vi.fn();
  const onRemove = handlers.onRemove ?? vi.fn();
  render(
    <MemoryRouter>
      <SyncQueueSection
        title="Ждут отправки"
        rows={rows}
        expanded={new Set(expanded)}
        onToggle={onToggle}
        onRetry={onRetry}
        onRemove={onRemove}
      />
    </MemoryRouter>,
  );
  return { onToggle, onRetry, onRemove };
}

describe('SyncQueueSection', () => {
  it('пустая секция ничего не рисует', () => {
    const { container } = render(
      <MemoryRouter>
        <SyncQueueSection title="Ждут отправки" rows={[]} expanded={new Set()} onToggle={vi.fn()} onRetry={vi.fn()} onRemove={vi.fn()} />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('закрытая строка: aria-expanded=false, тело скрыто, testid по id', () => {
    renderSection([row()]);
    expect(screen.getByTestId('sync-row-q1')).toHaveAttribute('data-kind', 'pending');
    expect(screen.getByTestId('sync-row-toggle-q1')).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Действие')).not.toBeVisible();
  });

  it('клик по шапке зовёт onToggle', async () => {
    const onToggle = vi.fn();
    renderSection([row()], [], { onToggle });
    await userEvent.click(screen.getByTestId('sync-row-toggle-q1'));
    expect(onToggle).toHaveBeenCalledWith('q1');
  });

  it('клавиатура: фокус на строке и Enter раскрывает', async () => {
    const onToggle = vi.fn();
    renderSection([row()], [], { onToggle });
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByTestId('sync-row-toggle-q1')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('раскрытая строка показывает detail и тон значения', () => {
    renderSection([row({
      details: [{ n: 'Соль', v: 'убрать', k: 'del' }, { n: 'Гречка', v: '450 г', k: 'to' }],
    })], ['q1']);
    expect(screen.getByTestId('sync-row-toggle-q1')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('убрать')).toHaveAttribute('data-k', 'del');
    expect(screen.getByText('450 г')).toHaveAttribute('data-k', 'to');
  });

  it('stuck: «Повторить» и «Снять» вызывают свои обработчики', async () => {
    const onRetry = vi.fn();
    const onRemove = vi.fn();
    renderSection([row({ kind: 'stuck', actions: ['retry', 'remove', 'trip'] })], ['q1'], { onRetry, onRemove });
    await userEvent.click(screen.getByTestId('sync-row-retry-q1'));
    await userEvent.click(screen.getByTestId('sync-row-remove-q1'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('pending: только «Открыть поход», без retry/remove', () => {
    renderSection([row({ actions: ['trip'] })], ['q1']);
    expect(screen.getByText('Открыть поход')).toHaveAttribute('href', '/trips/t1');
    expect(screen.queryByTestId('sync-row-retry-q1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sync-row-remove-q1')).not.toBeInTheDocument();
  });

  it('текущая строка: живая точка, без времени и действий', () => {
    renderSection([row({ current: true, right: '', actions: ['retry', 'remove', 'trip'] })], ['q1']);
    expect(screen.getByTestId('sync-row-q1')).toHaveAttribute('data-current', '1');
    expect(screen.getByText('сейчас')).toBeInTheDocument();
    expect(screen.queryByText('11:40')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sync-row-retry-q1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sync-row-remove-q1')).not.toBeInTheDocument();
  });

  it('причина ошибки выводится обычным текстом', () => {
    renderSection([row({ error: 'Сервер не принял данные (422)' })], ['q1']);
    expect(screen.getByText('Сервер не принял данные (422)')).toHaveClass('sync-err');
  });

  it('длинный заголовок остаётся в строке целиком (обрезка — CSS)', () => {
    const long = 'Очень длинное название приёма пищи, которое не должно ломать строку';
    renderSection([row({ title: long })]);
    expect(screen.getByText(long)).toHaveClass('sync-row-title');
  });
});
