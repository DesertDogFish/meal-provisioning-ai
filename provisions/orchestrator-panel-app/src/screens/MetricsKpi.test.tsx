// @vitest-environment happy-dom
/* k4889 · метрики S4: KPI считаются из строк итераций, пустой список даёт «—», а не 0.
   Статический рендер (react-dom/server) - без интерактива, поэтому без @testing-library. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PanelProvider } from '../components/panelStore';
import {
  Metrics,
  calibrationK,
  flowEfficiency,
  forecastErrorPct,
  median,
  throughputPerDay,
  type IterationRow,
} from './Metrics';

function row(overrides: Partial<IterationRow> = {}): IterationRow {
  return {
    id: 'k1', date: '2026-12-17', c: 2, estimateMin: 10, factMin: 12,
    codeMin: 8, reviewMin: 2, startLagMin: 4, model: 'Flash 4.1', ...overrides,
  };
}

function renderMetrics(rows: IterationRow[]): HTMLElement {
  const html = renderToStaticMarkup(
    <PanelProvider>
      <Metrics data={{ iterations: rows, experiments: [], calibration: [] }} today="2026-12-18" />
    </PanelProvider>,
  );
  const host = document.createElement('div');
  host.innerHTML = html;
  return host;
}

function kpiValues(host: HTMLElement): string[] {
  return [...host.querySelectorAll('.kpi-value')].map((node) => node.textContent?.replace(/\s+/g, ' ').trim() ?? '');
}

describe('метрики: KPI-расчёты', () => {
  it('k калибровки - медиана факт/C с одним знаком, пусто - null', () => {
    expect(calibrationK([])).toBeNull();
    expect(calibrationK([row({ c: 2, factMin: 12 }), row({ c: 3, factMin: 15 })])).toBe(5.5);
    expect(calibrationK([row({ c: 2, factMin: 13 })])).toBe(6.5);
  });

  it('flow efficiency - доля работы в цикл-тайме, без данных - null', () => {
    expect(flowEfficiency([])).toBeNull();
    expect(flowEfficiency([row({ factMin: 10, codeMin: 6, reviewMin: 1 }), row({ factMin: 20, codeMin: 12, reviewMin: 2 })])).toBe(70);
  });

  it('throughput - карточки в день, без итераций - null', () => {
    expect(throughputPerDay([], 7)).toBeNull();
    expect(throughputPerDay([row(), row(), row(), row(), row()], 7)).toBe(0.7);
  });

  it('ошибка прогноза не прячется за нулём: пусто - null', () => {
    expect(forecastErrorPct([])).toBeNull();
    expect(median([])).toBeNull();
  });
});

describe('метрики: KPI-ряд на экране', () => {
  it('шесть KPI посчитаны из двух итераций', () => {
    const host = renderMetrics([
      row({ id: 'k1', date: '2026-12-17', c: 2, estimateMin: 10, factMin: 12, codeMin: 8, reviewMin: 2, startLagMin: 4 }),
      row({ id: 'k2', date: '2026-12-16', c: 3, estimateMin: 20, factMin: 24, codeMin: 16, reviewMin: 4, startLagMin: 6 }),
    ]);
    expect(kpiValues(host)).toEqual(['12 мин', '3 мин', '20%', '7.0', '83%', '0.3/день']);
    expect([...host.querySelectorAll('.kpi-foot')].map((n) => n.textContent)).toContain('по 2 итерациям');
  });

  it('пустые итерации дают прочерки во всех KPI, а не нули', () => {
    const host = renderMetrics([]);
    expect(kpiValues(host)).toEqual(['— мин', '— мин', '—', '—', '—', '—/день']);
    expect(host.textContent).not.toContain('0%');
  });
});