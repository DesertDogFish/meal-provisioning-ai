/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { useResolutionPage } from '../resolution/useResolutionPage';

import ResolutionMobile from './ResolutionMobile';

type Vm = ReturnType<typeof useResolutionPage>;

/** Достаточно полей пустого экрана; остальное - заглушки типа. */
function vm(over: Record<string, unknown> = {}): Vm {
  return {
    counts: { waiting: 0, auto: 0, linked: 0, rejected: 0 },
    allItems: [], busy: false, products: [], categories: [], createFor: null,
    runAgain: vi.fn(), reload: vi.fn(), setCreateFor: vi.fn(), handleConfirm: vi.fn(),
    handleReject: vi.fn(), handleUndoReject: vi.fn(), handlePick: vi.fn(), handleCreated: vi.fn(),
    ...over,
  } as unknown as Vm;
}

afterEach(cleanup);

describe('ResolutionMobile: пустой разбор (k1699)', () => {
  it('пустое состояние даёт действие «Проверить снова»', () => {
    const runAgain = vi.fn();
    render(<MemoryRouter><ResolutionMobile vm={vm({ runAgain })} /></MemoryRouter>);
    expect(screen.getByTestId('resolution-empty')).toBeTruthy();
    // в топбаре есть иконка с тем же aria-label — берём кнопку в пустом состоянии
    const buttons = screen.getAllByRole('button', { name: 'Проверить снова' });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(runAgain).toHaveBeenCalledTimes(1);
  });
});
