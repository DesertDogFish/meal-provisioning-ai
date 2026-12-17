// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PanelProvider } from '../components/panelStore';
import {
  DEFAULT_METRICS,
  Metrics,
  filterByPeriod,
  forecastErrorPct,
  median,
  type IterationRow,
} from './Metrics';

afterEach(cleanup);

function row(id: string, date: string, overrides: Partial<IterationRow> = {}): IterationRow {
  return {
    id, date, c: 2, estimateMin: 10, factMin: 12, codeMin: 8, reviewMin: 2, startLagMin: 4, model: 'Flash 4.1',
    ...overrides,
  };
}

function renderMetrics(ui: React.ReactElement) {
  return render(<PanelProvider>{ui}</PanelProvider>);
}

describe('метрики: расчёты', () => {
  it('медиана: чётный и нечётный набор, пустой список - null', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it('ошибка прогноза - MAPE, пустой список не притворяется нулём', () => {
    expect(forecastErrorPct([])).toBeNull();
    expect(forecastErrorPct([row('k1', '2026-12-17', { estimateMin: 10, factMin: 12 })])).toBe(20);
  });

  it('период отсекает старые итерации по дате', () => {
    const rows = [row('k1', '2026-12-17'), row('k2', '2026-11-01')];
    expect(filterByPeriod(rows, 7).map((item) => item.id)).toEqual(['k1']);
    expect(filterByPeriod(rows, 90).map((item) => item.id)).toEqual(['k1', 'k2']);
  });
});

describe('метрики: экран', () => {
  it('пустые данные дают пустое состояние в каждом блоке, а не нули', () => {
    renderMetrics(<Metrics data={{ iterations: [], experiments: [], calibration: [] }} />);
    expect(screen.getAllByText('нет данных: нужен замер').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('нет итераций за период')).toBeTruthy();
    expect(screen.getByText('Экспериментов нет - запустится по боли из журнала')).toBeTruthy();
    expect(screen.queryByText('0%')).toBeNull();
  });

  it('переключатель периода меняет таблицу', () => {
    const data = {
      ...DEFAULT_METRICS,
      iterations: [row('k4687', '2026-12-17'), row('k4690', '2026-10-01')],
    };
    renderMetrics(<Metrics data={data} />);
    expect(screen.getByText('k4687')).toBeTruthy();
    expect(screen.queryByText('k4690')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '90 дней' }));
    expect(screen.getByText('k4690')).toBeTruthy();
  });

  it('ошибка блока калибровки живёт отдельно и лечится кнопкой «Повторить»', () => {
    renderMetrics(<Metrics calibrationError />);
    expect(screen.getByRole('alert').textContent).toContain('Калибровка недоступна');
    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByText('Flash 4.1').length).toBeGreaterThan(0);
  });

  it('эксперименты: идущие, принятые и откаченные показаны по статусу', () => {
    renderMetrics(<Metrics />);
    expect(screen.getByText('maxSessionMinutes')).toBeTruthy();
    expect(screen.getByText(/maxContextTokens — принят/)).toBeTruthy();
    expect(screen.getByText(/reviewWipLimit — откачен/)).toBeTruthy();
    expect(screen.getByText('2 идут')).toBeTruthy();
  });

  it('таблица итераций ссылается на карточку доски', () => {
    renderMetrics(<Metrics data={{ ...DEFAULT_METRICS, iterations: [row('k4687', '2026-12-17')] }} />);
    const link = screen.getByRole('link', { name: 'k4687' });
    expect(link.getAttribute('href')).toBe('/board');
  });
});
