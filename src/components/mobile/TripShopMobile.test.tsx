/// <reference types="vitest/globals" />
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ChecklistGroup } from '../../utils/checklist';

import TripShopMobile from './TripShopMobile';

// k2116: сеть управляется тестом; по умолчанию онлайн.
vi.mock('../../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

afterEach(cleanup);

describe('k2116: офлайн-баннер в ③', () => {
  it('офлайн: баннер виден, магазин продолжает работать', async () => {
    const { useOffline } = await import('../../hooks/useOffline');
    vi.mocked(useOffline).mockReturnValue({ online: false, offlineMode: true });
    setup();
    expect(screen.getByTestId('screen-offline')).toBeTruthy();
    expect(screen.getByTestId('m-trip-shop')).toBeTruthy();
    vi.mocked(useOffline).mockReturnValue({ online: true, offlineMode: false });
  });
});

const groups: ChecklistGroup[] = [
  {
    category: 'Крупы',
    rows: [{
      ingredientId: 'i1', name: 'Гречка', unit: 'KG', needed: 1, packSize: null,
      packsToBuy: null, buyAmount: 1, leftover: 0, category: 'Крупы', pieceWeightG: null,
    }],
  },
];

const setup = () => render(
  <TripShopMobile groups={groups} bought={new Set()} onToggleRow={vi.fn()} onSetAll={vi.fn()} />,
);

const HINT = /Чек-лист для закупки/;

describe('TripShopMobile — k1676 п.14: подсказка-баннер', () => {
  it('виден при входе и исчезает после отметки покупки', () => {
    setup();
    expect(screen.getByText(HINT)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Куплено: Гречка'));
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it('исчезает после правки количества в строке', () => {
    setup();
    fireEvent.click(screen.getByLabelText('Изменить количество: Гречка'));
    const field = screen.getByLabelText('Фактически беру: Гречка');
    fireEvent.change(field, { target: { value: '5' } });
    fireEvent.blur(field);
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it('исчезает после поиска и возвращается при новом входе', () => {
    const first = setup();
    fireEvent.change(screen.getByLabelText('Найти продукт'), { target: { value: 'гр' } });
    expect(screen.queryByText(HINT)).toBeNull();
    first.unmount();
    setup();
    expect(screen.getByText(HINT)).toBeTruthy();
  });
});

/**
 * k3452: фактическое количество хранится по ingredientId (как в TripShopTab).
 * Регресс: строка искала его по ключу отметки checklistRowKey и после reload
 * показывала расчётное «нужно» вместо введённого факта.
 */
describe('k3452: фактическое количество по ingredientId', () => {
  it('показывает сохранённый факт и отдаёт правку в onQtyCommit', () => {
    const onQtyCommit = vi.fn();
    render(
      <TripShopMobile
        groups={groups}
        bought={new Set()}
        onToggleRow={vi.fn()}
        onSetAll={vi.fn()}
        actualQty={{ i1: { amount: 0.1, unit: 'кг' } }}
        onQtyCommit={onQtyCommit}
      />,
    );
    const amt = screen.getByLabelText('Изменить количество: Гречка');
    expect(amt.textContent).toMatch(/0,1/);
    fireEvent.click(amt);
    const input = screen.getByLabelText('Фактически беру: Гречка');
    fireEvent.change(input, { target: { value: '0,2' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // happy-dom не шлёт blur от blur() в keydown-обработчике — дожимаем явно (контракт onBlur).
    fireEvent.blur(input);
    expect(onQtyCommit).toHaveBeenCalledWith('i1', { amount: 0.2, unit: 'кг' });
  });
});
