import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { checklistRowKey, toChecklistRow } from '../utils/checklist';

import { TripShopTab } from './TripShopTab';

// k2116: сеть управляется тестом; по умолчанию онлайн.
vi.mock('../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

const rowA = toChecklistRow({ ingredientId: '1', ingredientName: 'Лук', unit: 'г', totalAmount: 100 });
const rowB = toChecklistRow({ ingredientId: '2', ingredientName: 'Морковь', unit: 'г', totalAmount: 50 });
const groups = [{ category: 'Овощи', rows: [rowA, rowB] }];
const baseProps = {
  groups,
  actualQty: {},
  onToggleRow: () => {},
  onCommitActualQty: () => {},
  onSetAll: () => {},
};

describe('k2116: офлайн-баннер на ③', () => {
  it('офлайн: баннер виден, магазин на месте', async () => {
    const { useOffline } = await import('../hooks/useOffline');
    vi.mocked(useOffline).mockReturnValue({ online: false, offlineMode: true });
    render(<TripShopTab {...baseProps} bought={new Set()} />);
    expect(screen.getByTestId('screen-offline')).toBeTruthy();
    expect(screen.getByTestId('trip-shop')).toBeTruthy();
    vi.mocked(useOffline).mockReturnValue({ online: true, offlineMode: false });
  });
});

describe('TripShopTab: фильтр «Осталось»', () => {
  it('включили фильтр — остались только неотмеченные', () => {
    render(<TripShopTab {...baseProps} bought={new Set([checklistRowKey(rowA)])} />);
    fireEvent.click(screen.getByRole('button', { name: /Осталось 1/ }));
    expect(screen.queryByText(/Лук/)).not.toBeInTheDocument();
    expect(screen.getByText('Морковь')).toBeInTheDocument();
  });

  it('отметили последнюю — пустое состояние «Всё куплено» и возврат к списку', () => {
    const { rerender } = render(<TripShopTab {...baseProps} bought={new Set([checklistRowKey(rowA)])} />);
    fireEvent.click(screen.getByRole('button', { name: /Осталось 1/ }));
    rerender(<TripShopTab {...baseProps} bought={new Set([checklistRowKey(rowA), checklistRowKey(rowB)])} />);
    expect(screen.getByText('Всё куплено')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Показать весь список' }));
    expect(screen.getByText(/Лук/)).toBeInTheDocument();
    expect(screen.getByText('Морковь')).toBeInTheDocument();
  });
});
