// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PanelProvider } from '../components/panelStore';
import { ToolError } from '../api/errors';
import {
  SEED_ITERATIONS,
  createMetricsApi,
  createMockMetricsTransport,
  summarizeMetrics,
  type IterationRow as LiveIterationRow,
  type MockMetricsSeed,
} from '../api/metrics';
import {
  DEFAULT_METRICS,
  Metrics,
  MetricsLive,
  filterByPeriod,
  forecastErrorPct,
  median,
  sparklinePoints,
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
/* ---------- живой отчёт metrics-report (k5213) ---------- */

function liveRow(overrides: Partial<LiveIterationRow> = {}): LiveIterationRow {
  return {
    cardId: 'k1', date: '2026-12-18', durationMin: 10, files: 2, lines: 40,
    gates: 2, model: 'sub/subq-savant-1.4', kind: 'feat', empty: false, ...overrides,
  };
}

function setupLive(seed?: MockMetricsSeed) {
  const transport = createMockMetricsTransport({ seed });
  return { transport, api: createMetricsApi(transport) };
}

describe('живой отчёт: сводка и sparkline', () => {
  it('сводка считает медиану, k, пустые и типы из строк', () => {
    const rows = [
      liveRow({ cardId: 'k1', durationMin: 10 }),
      liveRow({ cardId: 'k2', durationMin: 20, kind: 'docs' }),
      liveRow({ cardId: 'k3', durationMin: null, kind: 'docs', files: 0, empty: true }),
    ];
    expect(summarizeMetrics(rows, 9.5)).toEqual({
      iterations: 3,
      medianMin: 15,
      k: 9.5,
      emptyCount: 1,
      byKind: { feat: 1, docs: 2 },
    });
    expect(summarizeMetrics([], null)).toEqual({ iterations: 0, medianMin: null, k: null, emptyCount: 0, byKind: {} });
  });

  it('sparkline: точки по значениям, одно значение - плоская линия, пусто - пусто', () => {
    expect(sparklinePoints([])).toBe('');
    expect(sparklinePoints([10]).split(' ')).toHaveLength(2);
    const points = sparklinePoints([10, 20, 30]);
    const ys = points.split(' ').map((point) => Number(point.split(',')[1]));
    expect(ys).toHaveLength(3);
    expect(ys[0]).toBeGreaterThan(ys[2]);
    expect(points.startsWith('0.00,')).toBe(true);
    expect(points).toContain('100.00,');
  });
});

describe('живой отчёт: контракт metrics_report', () => {
  it('report разбирает конверт и считает сводку из строк', async () => {
    const { api, transport } = setupLive({
      rows: [liveRow({ cardId: 'k1', durationMin: 10 }), liveRow({ cardId: 'k2', durationMin: 20 })],
      k: 11,
    });
    const report = await api.report();
    expect(report.rows.map((row) => row.cardId)).toEqual(['k1', 'k2']);
    expect(report.summary).toMatchObject({ iterations: 2, medianMin: 15, k: 11, emptyCount: 0 });
    expect(transport.calls()).toEqual([{ name: 'metrics_report', args: {} }]);
  });

  it('last ограничивает снимок хвостом журнала', async () => {
    const { api, transport } = setupLive();
    const report = await api.report({ last: 3 });
    expect(report.rows.map((row) => row.cardId)).toEqual(SEED_ITERATIONS.slice(-3).map((row) => row.cardId));
    expect(transport.calls()[0].args).toEqual({ last: 3 });
  });

  it('failNext бросает ошибку один раз, повтор отвечает', async () => {
    const { transport, api } = setupLive();
    transport.failNext('metrics_report', new ToolError({ code: 'server', message: 'store метрик недоступен' }));
    await expect(api.report()).rejects.toThrow('store метрик недоступен');
    await expect(api.report()).resolves.toMatchObject({ rows: SEED_ITERATIONS });
  });

  it('ответ без rows и битая строка - malformed, а не пустая таблица', async () => {
    const noRows = createMetricsApi({ call: async () => ({ ok: true }) });
    await expect(noRows.report()).rejects.toThrow(/без списка rows/);
    const badDate = createMetricsApi({ call: async () => ({ ok: true, rows: [{ cardId: 'k1', date: '18.12' }], k: null }) });
    await expect(badDate.report()).rejects.toThrow(/date/);
  });
});

describe('живой отчёт: экран', () => {
  it('KPI из сводки отчёта', async () => {
    const { api } = setupLive({
      rows: [
        liveRow({ cardId: 'k1', durationMin: 10 }),
        liveRow({ cardId: 'k2', durationMin: 20 }),
        liveRow({ cardId: 'k3', durationMin: 30, files: 0, empty: true }),
      ],
      k: 9.5,
    });
    render(<MetricsLive api={api} />);
    const kpi = await screen.findByRole('group', { name: 'Сводка живого отчёта' });
    const values = [...kpi.querySelectorAll('.kpi-value')].map((node) => node.textContent?.replace(/\s+/g, ' ').trim());
    expect(values).toEqual(['3', '20 мин', '9.5', '1']);
  });

  it('таблица: строки отчёта, сортировка по колонке меняет порядок', async () => {
    const { api } = setupLive({
      rows: [liveRow({ cardId: 'k1', durationMin: 30 }), liveRow({ cardId: 'k2', durationMin: 10 })],
    });
    render(<MetricsLive api={api} />);
    const table = await screen.findByRole('table', { name: 'Итерации metrics-report' });
    const firstId = () => table.querySelector('tbody tr td')?.textContent ?? '';
    expect(firstId()).toContain('k1');
    fireEvent.click(within(table).getByRole('button', { name: /мин/ }));
    expect(firstId()).toContain('k2');
    fireEvent.click(within(table).getByRole('button', { name: /мин/ }));
    expect(firstId()).toContain('k1');
  });

  it('фильтр по типу и модели оставляет совпавшие строки и сбрасывается', async () => {
    const { api } = setupLive({
      rows: [
        liveRow({ cardId: 'k1', kind: 'feat', model: 'm-a' }),
        liveRow({ cardId: 'k2', kind: 'docs', model: 'm-b' }),
        liveRow({ cardId: 'k3', kind: 'docs', model: 'm-a' }),
      ],
    });
    render(<MetricsLive api={api} />);
    const table = await screen.findByRole('table', { name: 'Итерации metrics-report' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Фильтр по типу' }), { target: { value: 'docs' } });
    expect(table.querySelectorAll('tbody tr')).toHaveLength(2);
    fireEvent.change(screen.getByRole('combobox', { name: 'Фильтр по модели' }), { target: { value: 'm-a' } });
    expect([...table.querySelectorAll('tbody tr')].map((tr) => tr.querySelector('td')?.textContent)).toEqual(['k3']);
    fireEvent.change(screen.getByRole('combobox', { name: 'Фильтр по типу' }), { target: { value: 'feat' } });
    expect(table.querySelectorAll('tbody tr')).toHaveLength(1);
    fireEvent.change(screen.getByRole('combobox', { name: 'Фильтр по модели' }), { target: { value: 'm-b' } });
    expect(screen.getByText('под фильтр ничего не попало')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить' }));
    expect(screen.getByRole('table', { name: 'Итерации metrics-report' }).querySelectorAll('tbody tr')).toHaveLength(3);
  });

  it('пустая строка помечена чипом «пусто»', async () => {
    const { api } = setupLive({ rows: [liveRow({ cardId: 'k1' }), liveRow({ cardId: 'k2', files: 0, empty: true })] });
    render(<MetricsLive api={api} />);
    const table = await screen.findByRole('table', { name: 'Итерации metrics-report' });
    expect(within(table).getByText('пусто').closest('tr')?.className).toBe('is-empty');
  });

  it('sparkline рисуется по длительностям видимых строк', async () => {
    const { api } = setupLive({
      rows: [liveRow({ cardId: 'k1', durationMin: 10 }), liveRow({ cardId: 'k2', durationMin: 20 })],
    });
    render(<MetricsLive api={api} />);
    const svg = await screen.findByRole('img', { name: 'Длительность итераций: 10, 20 мин' });
    expect(svg.querySelector('polyline')?.getAttribute('points')?.split(' ')).toHaveLength(2);
  });

  it('пусто: сообщение вместо таблицы', async () => {
    const { api } = setupLive({ rows: [] });
    render(<MetricsLive api={api} />);
    expect(await screen.findByText('Итераций нет')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('ошибка: причина и «Повторить» до данных', async () => {
    const { api, transport } = setupLive();
    transport.failNext('metrics_report', new ToolError({ code: 'server', message: 'store метрик недоступен' }));
    render(<MetricsLive api={api} />);
    expect(await screen.findByText('Не удалось загрузить данные')).toBeTruthy();
    expect(screen.getByText('store метрик недоступен')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));
    expect(await screen.findByRole('table', { name: 'Итерации metrics-report' })).toBeTruthy();
  });

  it('loading: скелетон таблицы до ответа, таблицы нет', () => {
    const api = createMetricsApi({ call: () => new Promise<never>(() => {}) });
    render(<MetricsLive api={api} />);
    const skeleton = screen.getByRole('status');
    expect(skeleton.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('«Обновить» перезапрашивает отчёт', async () => {
    const { api, transport } = setupLive();
    render(<MetricsLive api={api} />);
    await screen.findByRole('table', { name: 'Итерации metrics-report' });
    expect(transport.calls()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /Обновить/ }));
    await waitFor(() => expect(transport.calls()).toHaveLength(2));
  });

  it('экран «Метрики» встраивает живой отчёт', async () => {
    renderMetrics(<Metrics />);
    expect(await screen.findByRole('region', { name: 'Живой отчёт metrics-report' })).toBeTruthy();
    expect(await screen.findByRole('table', { name: 'Итерации metrics-report' })).toBeTruthy();
  });
});
