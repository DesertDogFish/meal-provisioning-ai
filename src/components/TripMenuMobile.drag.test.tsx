/// <reference types="vitest/globals" />
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MenuDay } from '../types';
import type { Trip } from '../types/tripDetail';

import TripMenuMobile, { type TripMenuMobileProps } from './TripMenuMobile';

vi.mock('../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

const originalFromPoint = document.elementFromPoint;
afterEach(() => {
  cleanup();
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: originalFromPoint });
});

const trip = {
  id: '37', userId: 'u1', name: 'T', startDate: '2026-12-15', endDate: '2026-12-16', defaultPeople: 4,
  days: [
    { id: 'd1', tripId: '37', dayDate: '2026-12-15', meals: [{ id: 'm1', tripDayId: 'd1', mealType: 'BREAKFAST', recipeId: 'r1', sortOrder: 0 }] },
    { id: 'd2', tripId: '37', dayDate: '2026-12-16', meals: [{ id: 'm2', tripDayId: 'd2', mealType: 'LUNCH', recipeId: 'r2', sortOrder: 0 }] },
  ],
} as unknown as Trip;
const menuByDays = [
  { dayDate: '2026-12-15', meals: [{ mealType: 'BREAKFAST', recipeName: 'Овсянка' }], effectivePeople: 4 },
  { dayDate: '2026-12-16', meals: [{ mealType: 'LUNCH', recipeName: 'Суп' }], effectivePeople: 3 },
] as unknown as MenuDay[];

function setup(manualItems: TripMenuMobileProps['manualItems'] = []) {
  const props: TripMenuMobileProps = {
    trip, menuByDays, manualItems, stage: 'menu', onStage: vi.fn(), onBack: vi.fn(),
    onDayPeopleChange: vi.fn(), onSaveDayPeople: vi.fn(), onAddMeal: vi.fn(), onAddDayProduct: vi.fn(),
    onOpenComposition: vi.fn(), onDeleteMeal: vi.fn(), onDeleteManual: vi.fn(), onMoveMeal: vi.fn(), onMoveManual: vi.fn(),
  };
  const view = render(<TripMenuMobile {...props} />);
  return { ...view, props };
}

describe('k2938: DnD в мобильном меню', () => {
  it('перенос блюда в другой день: колбэк получает цель, ложный клик не открывает состав', () => {
    const { container, props } = setup();
    const targetRow = container.querySelector('[data-drag-id="m2"]') as Element;
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => targetRow) });

    const grip = screen.getByLabelText(/Перетащить Овсянка/);
    fireEvent.pointerDown(grip, { button: 0 });
    fireEvent.pointerMove(document, { clientX: 10, clientY: 200 });
    fireEvent.pointerUp(document);

    expect(props.onMoveMeal).toHaveBeenCalledWith('m1', 'd2', null);
    expect(document.querySelector('.drag-ghost')).toBeNull();

    // Браузер после pointerup достреливает click по строке — первый гасится.
    fireEvent.click(screen.getAllByTestId('m-meal-row')[0]);
    expect(props.onOpenComposition).not.toHaveBeenCalled();
    // Следующий клик снова обычный.
    fireEvent.click(screen.getAllByTestId('m-meal-row')[0]);
    expect(props.onOpenComposition).toHaveBeenCalledWith('d1', 'm1');
  });

  it('бросок мимо дня отменяет перенос, но ложный клик всё равно гасится', () => {
    const { props } = setup();
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => null) });
    const grip = screen.getByLabelText(/Перетащить Овсянка/);
    fireEvent.pointerDown(grip, { button: 0 });
    fireEvent.pointerMove(document, { clientX: 10, clientY: 10 });
    fireEvent.pointerUp(document);
    expect(props.onMoveMeal).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByTestId('m-meal-row')[0]);
    expect(props.onOpenComposition).not.toHaveBeenCalled();
  });

  it('продукт из блока дня переносится в другой день', () => {
    const { container, props } = setup([{ id: '14', tripId: '37', dayId: 'd1', ingredientId: '640', ingredientName: 'Арахис', unit: 'KG', amount: 0.2 }]);
    const targetRow = container.querySelector('[data-drag-id="m2"]') as Element;
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => targetRow) });
    const grip = screen.getByLabelText(/Перетащить Арахис/);
    fireEvent.pointerDown(grip, { button: 0 });
    fireEvent.pointerMove(document, { clientX: 10, clientY: 200 });
    fireEvent.pointerUp(document);
    expect(props.onMoveManual).toHaveBeenCalledWith('14', 'd2', null);
  });
});
