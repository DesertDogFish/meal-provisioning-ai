import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { checklistRowKey, toChecklistRow } from '../utils/checklist';

import { TripShopTab } from './TripShopTab';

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
