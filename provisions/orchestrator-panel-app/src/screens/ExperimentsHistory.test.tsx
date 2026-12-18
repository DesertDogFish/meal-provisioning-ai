// @vitest-environment happy-dom
/* k5058 · история решений в S4: таблица из журнала экспериментов через experiment_report,
   фильтр по решению, пусто/ошибка с повтором и KPI среднего эффекта принятых. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ToolError } from '../api/errors';
import {
  SEED_DECISION_RECORDS,
  createExperimentsHistoryApi,
  createMockExperimentReportTransport,
  summarizeDecisions,
  type ExperimentDecisionRow,
  type MockExperimentReportSeed,
} from '../api/experimentsHistory';
import { Experiments } from './Experiments';

afterEach(cleanup);

function setup(seed?: MockExperimentReportSeed) {
  const transport = createMockExperimentReportTransport({ seed });
  return { transport, historyApi: createExperimentsHistoryApi(transport) };
}

const table = () => screen.getByRole('table', { name: 'История решений по экспериментам' });

describe('история решений: сводка', () => {
  it('считает принятые/откаченные/завершённые продления и средний эффект принятых', () => {
    expect(summarizeDecisions(SEED_DECISION_RECORDS)).toEqual({ adopted: 2, reverted: 1, extended: 1, avgEffect: -1 });
  });

  it('продление без остановки - не решение, принятые без эффекта не тянут среднее', () => {
    const rows: ExperimentDecisionRow[] = [
      { id: 'a', ruleId: 'r1', decision: 'extend', effectPct: 5, ci: null, nCards: 1, stoppedAt: null },
      { id: 'b', ruleId: 'r2', decision: 'adopt', effectPct: null, ci: null, nCards: 2, stoppedAt: '2026-12-01T00:00:00Z' },
    ];
    expect(summarizeDecisions(rows)).toEqual({ adopted: 1, reverted: 0, extended: 0, avgEffect: null });
  });
});

describe('история решений: экран S4', () => {
  it('рисует таблицу решений и KPI среднего эффекта принятых', async () => {
    const { historyApi } = setup();
    render(<Experiments historyApi={historyApi} />);

    const grid = await screen.findByRole('table', { name: 'История решений по экспериментам' });
    expect(within(grid).getAllByRole('row')).toHaveLength(SEED_DECISION_RECORDS.length + 1);
    expect(within(grid).getByText('pool.maxWorkers')).toBeTruthy();
    expect(within(grid).getByText('CI [−12%, −1%]')).toBeTruthy();
    expect(within(grid).getAllByText('принят')).toHaveLength(2);
    expect(within(grid).getByText('идёт')).toBeTruthy();
    expect(screen.getByText('−1%')).toBeTruthy();
    expect(screen.getByText('принято 2 · откачено 1 · продлено 1')).toBeTruthy();
  });

  it('читает журнал инструментом experiment_report', async () => {
    const { transport, historyApi } = setup();
    render(<Experiments historyApi={historyApi} />);
    await screen.findByRole('table', { name: 'История решений по экспериментам' });
    expect(transport.calls()).toHaveLength(1);
    expect(transport.calls()[0]).toMatchObject({ name: 'experiment_report', args: {} });
  });

  it('фильтр по решению сужает таблицу, KPI остаётся по всему журналу', async () => {
    const { historyApi } = setup();
    render(<Experiments historyApi={historyApi} />);
    await screen.findByRole('table', { name: 'История решений по экспериментам' });

    fireEvent.change(screen.getByLabelText('Решение'), { target: { value: 'revert' } });
    expect(within(table()).getAllByRole('row')).toHaveLength(2);
    expect(within(table()).getByText('review.wipLimit')).toBeTruthy();
    expect(within(table()).queryByText('pool.maxWorkers')).toBeNull();
    expect(screen.getByText('1 из 6')).toBeTruthy();
    expect(screen.getByText('−1%')).toBeTruthy();
  });

  it('фильтр без совпадений говорит об этом, а не «Решений пока нет»', async () => {
    const onlyAdopted: ExperimentDecisionRow[] = [SEED_DECISION_RECORDS[1]];
    const { historyApi } = setup({ records: onlyAdopted });
    render(<Experiments historyApi={historyApi} />);
    await screen.findByRole('table', { name: 'История решений по экспериментам' });

    fireEvent.change(screen.getByLabelText('Решение'), { target: { value: 'revert' } });
    expect(screen.getByText('Нет решений с этим фильтром')).toBeTruthy();
    expect(screen.queryByText('Решений пока нет')).toBeNull();
  });

  it('пустой журнал: «Решений пока нет» без таблицы', async () => {
    const { historyApi } = setup({ records: [] });
    render(<Experiments historyApi={historyApi} />);

    expect(await screen.findByText('Решений пока нет')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'История решений по экспериментам' })).toBeNull();
  });

  it('ошибка чтения журнала лечится «Повторить»', async () => {
    const { transport, historyApi } = setup();
    transport.failNext(new ToolError({ code: 'server', message: 'Журнал экспериментов недоступен' }));
    render(<Experiments historyApi={historyApi} />);

    expect(await screen.findByText('Не удалось загрузить данные')).toBeTruthy();
    expect(screen.getByText('Журнал экспериментов недоступен')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Повторить/ }));

    expect(await screen.findByRole('table', { name: 'История решений по экспериментам' })).toBeTruthy();
  });
});
