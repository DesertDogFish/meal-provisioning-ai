import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import LogsCard, { logBadge, logMessage, logTime } from './LogsCard';

afterEach(cleanup);

/**
 * k1239: статусы журнала. Реальный отказ бэкенда — `FAILED`
 * (`PriceSyncService.statusOf`: errors>0 && created+updated===0 → FAILED),
 * а не `ERROR`: отказ не должен маскироваться под сводку «0 позиций».
 */
const entry = (status: string, extra: Record<string, unknown> = {}) => ({
  id: 1,
  status,
  createdCount: 0,
  updatedCount: 0,
  errorCount: 0,
  provider: 'ROSSTAT',
  startedAt: '2026-12-10T01:37:48',
  ...extra,
});

describe('LogsCard: статусы', () => {
  it('FAILED → «синхронизация не удалась», бейдж «ошибка» (не сводка с нулями)', () => {
    expect(logMessage(entry('FAILED', { errorCount: 3 }))).toBe('ЕМИСС · цены — синхронизация не удалась');
    expect(logBadge('FAILED')).toEqual({ cls: 'warn', text: 'ошибка' });
  });

  it('ERROR остаётся алиасом отказа', () => {
    expect(logMessage(entry('ERROR'))).toBe('ЕМИСС · цены — синхронизация не удалась');
    expect(logBadge('ERROR')).toEqual({ cls: 'warn', text: 'ошибка' });
  });

  it('SUCCESS → сводка «N позиций, ошибок 0», бейдж «ок»', () => {
    // Разделитель тысяч ru-RU — неразрывный пробел, поэтому ожидание собираем тем же API.
    const total = (4146).toLocaleString('ru-RU');
    expect(logMessage(entry('SUCCESS', { updatedCount: 4146 }))).toBe(`ЕМИСС · цены — ${total} позиций, ошибок 0`);
    expect(logBadge('SUCCESS')).toEqual({ cls: 'ok', text: 'ок' });
  });

  it('PARTIAL → сводка, но бейдж «ошибка»', () => {
    expect(logMessage(entry('PARTIAL', { updatedCount: 10, errorCount: 2 }))).toBe('ЕМИСС · цены — 10 позиций, ошибок 2');
    expect(logBadge('PARTIAL')).toEqual({ cls: 'warn', text: 'ошибка' });
  });

  it('RUNNING → «синхронизация идёт», бейдж «идёт»', () => {
    expect(logMessage(entry('RUNNING'))).toBe('ЕМИСС · цены — синхронизация идёт');
    expect(logBadge('RUNNING')).toEqual({ cls: 'warn', text: 'идёт' });
  });

  it('неизвестный статус тоже считается отказом, а не сводкой', () => {
    expect(logMessage(entry('SOMETHING_NEW'))).toBe('ЕМИСС · цены — синхронизация не удалась');
  });

  it('время записи — формат макета «HH:MM» от startedAt', () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const startedAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T09:12:00`;
    expect(logTime(entry('SUCCESS', { startedAt }) as never)).toBe('сегодня 09:12');
    expect(logTime(entry('SUCCESS', { startedAt: null }) as never)).toBe('');
  });

describe('LogsCard: пустой журнал с действием (k1699 п.4)', () => {
  it('пусто: подсказка и «Запустить синхронизацию»', () => {
    const onSync = vi.fn();
    render(<LogsCard logs={[]} onSync={onSync} />);
    expect(screen.getByTestId('sync-logs-empty')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Запустить синхронизацию' }));
    expect(onSync).toHaveBeenCalledTimes(1);
  });

  it('пусто без колбэка: кнопки нет (не мёртвая)', () => {
    render(<LogsCard logs={[]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
});
