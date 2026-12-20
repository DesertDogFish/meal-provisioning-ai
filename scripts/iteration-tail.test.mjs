/// <reference types="vitest/globals" />
import { describe, expect, it, vi } from 'vitest';

import { dashboardOk, dashboardOkLine, finishIteration, runIterationTail } from '../dsh-orchestrator/lib/guard/lib/iteration-tail.mjs';

describe('iteration-tail: порядок хвоста (k2244)', () => {
  it('дашборд пересобирается ДО guard', () => {
    const { order } = runIterationTail({ rebuildDashboard: () => {}, runGuard: () => {} });
    expect(order).toEqual(['dashboard', 'guard']);
  });

  it('падение дашборда не отменяет guard', () => {
    const guard = vi.fn();
    const { guardError } = runIterationTail({
      rebuildDashboard: () => { throw new Error('vite упал'); },
      runGuard: guard,
    });
    expect(guard).toHaveBeenCalledTimes(1);
    expect(guardError).toBeNull();
  });

  it('падение guard возвращается в результате', () => {
    const boom = new Error('guard не чист');
    const { guardError, order } = runIterationTail({ runGuard: () => { throw boom; } });
    expect(guardError).toBe(boom);
    expect(order).toEqual(['dashboard', 'guard']);
  });
});

describe('iteration-tail: галочка дашборда (k2244)', () => {
  it('при проблемах галочка НЕ пушится', () => {
    const push = vi.fn();
    expect(dashboardOkLine([{ rule: 'dashboard-stale' }], push)).toBe(false);
    expect(push).not.toHaveBeenCalled();
  });

  it('без проблем галочка пушится один раз', () => {
    const push = vi.fn();
    expect(dashboardOkLine([], push)).toBe(true);
    expect(push).toHaveBeenCalledWith('дашборд: маркер, свежесть и содержимое');
  });
});

describe('iteration-tail: имена контракта k2244', () => {
  it('finishIteration: сначала дашборд, затем guard', () => {
    const order = [];
    finishIteration({ rebuildDashboard: () => order.push('dashboard'), runGuard: () => order.push('guard') });
    expect(order).toEqual(['dashboard', 'guard']);
  });

  it('dashboardOk: при проблемах галочки нет', () => {
    const push = vi.fn();
    expect(dashboardOk([{ rule: 'dashboard-marker' }], push)).toBe(false);
    expect(push).not.toHaveBeenCalled();
  });
});
