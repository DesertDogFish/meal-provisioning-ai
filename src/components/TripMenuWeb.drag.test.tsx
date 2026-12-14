/// <reference types="vitest/globals" />
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MenuDay, Trip } from '../types';

import TripMenuWeb, { type TripMenuWebProps } from './TripMenuWeb';

vi.mock('../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

const originalFromPoint = document.elementFromPoint;
afterEach(() => {
  cleanup();
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: originalFromPoint });
});

const trip = {
  id: '37', userId: 'u1', name: 'T', startDate: '2026-12-15', endDate: '2026-12-16', defaultPeople: 4,
  days: [
    { id: '112', tripId: '37', dayDate: '2026-12-15', meals: [{ id: 'm1', tripDayId: '112', mealType: 'BREAKFAST', recipeId: 'r1', sortOrder: 0 }] },
    { id: '113', tripId: '37', dayDate: '2026-12-16', meals: [{ id: 'm2', tripDayId: '113', mealType: 'LUNCH', recipeId: 'r2', sortOrder: 0 }] },
  ],
} as unknown as Trip;
const menuByDays = [
  { dayDate: '2026-12-15', meals: [{ mealType: 'BREAKFAST', recipeName: 'Овсянка' }], effectivePeople: 4 },
  { dayDate: '2026-12-16', meals: [{ mealType: 'LUNCH', recipeName: 'Суп' }], effectivePeople: 3 },
] as unknown as MenuDay[];

function setup() {
  const props: TripMenuWebProps = {
    trip, menuByDays, manualItems: [],
    onDayPeopleChange: vi.fn(), onSaveDayPeople: vi.fn(), onAddMeal: vi.fn(), onAddDayProduct: vi.fn(),
    onOpenComposition: vi.fn(), onDeleteMeal: vi.fn(), onDeleteManual: vi.fn(), onMoveMeal: vi.fn(), onMoveManual: vi.fn(),
  };
  const view = render(<TripMenuWeb {...props} />);
  return { ...view, props };
}

describe('k2938: DnD в веб-меню', () => {
  it('перенос блюда в другой день отдаёт цель и не открывает состав после жеста', () => {
    const { container, props } = setup();
    const targetRow = container.querySelector('[data-drag-id="m2"]') as Element;
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => targetRow) });
    const grip = screen.getByLabelText(/Перетащить Овсянка/);
    fireEvent.pointerDown(grip, { button: 0 });
    fireEvent.pointerMove(document, { clientX: 10, clientY: 200 });
    fireEvent.pointerUp(document);
    expect(props.onMoveMeal).toHaveBeenCalledWith('m1', '113', null);
    fireEvent.click(container.querySelectorAll('.meal')[0]);
    expect(props.onOpenComposition).not.toHaveBeenCalled();
  });
});
