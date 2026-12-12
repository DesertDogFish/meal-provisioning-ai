/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';

import type { TripManualItem } from '../api/tripManualItems';
import type { MenuDay } from '../types';
import type { Trip } from '../types/tripDetail';

import TripMenuMobile, { type TripMenuMobileProps } from './TripMenuMobile';

/**
 * k1687: ручные позиции в мобильном «Меню» (trip2.html `manualFor`/`manualTrip`).
 * Блок «Добавлено к дню» и секция «На весь поход» рисуются из `manualItems`
 * (API `GET /trips/{id}/manual-items`); без позиций блока нет.
 */

// k2116: сеть управляется тестом; по умолчанию онлайн.
vi.mock('../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

afterEach(cleanup);

const DAY_ID = '112';

const trip = {
  id: '37',
  userId: 'u1',
  name: 'AGENT TEST — полигон агентов',
  startDate: '2026-12-15',
  endDate: '2026-12-17',
  defaultPeople: 1,
  days: [{
    id: DAY_ID, tripId: '37', dayDate: '2026-12-15',
    meals: [{ id: 'm1', recipeId: '431', mealType: 'BREAKFAST', servings: 1 }],
  }],
} as unknown as Trip;

const menuByDays: MenuDay[] = [{
  dayDate: '2026-12-15',
  meals: [{ mealType: 'BREAKFAST', recipeName: 'Trail mix «Энергия»' }],
  effectivePeople: 1,
} as unknown as MenuDay];

const item = (over: Partial<TripManualItem> = {}): TripManualItem => ({
  id: '14', tripId: '37', dayId: DAY_ID, ingredientId: '640',
  ingredientName: 'Арахис', unit: 'KG', amount: 0.2, ...over,
});

function setup(manualItems: TripManualItem[] = [], tripOverride?: Trip) {
  const onDeleteManual = vi.fn();
  const props: TripMenuMobileProps = {
    trip: tripOverride ?? trip,
    menuByDays,
    manualItems,
    stage: 'menu',
    onStage: vi.fn(),
    onBack: vi.fn(),
    onDayPeopleChange: vi.fn(),
    onSaveDayPeople: vi.fn(),
    onAddMeal: vi.fn(),
    onAddDayProduct: vi.fn(),
    onOpenComposition: vi.fn(),
    onDeleteMeal: vi.fn(),
    onDeleteManual,
  };
  const view = render(<TripMenuMobile {...props} />);
  return { ...view, props, onDeleteManual };
}

describe('k2116: офлайн-баннер на ①', () => {
  it('офлайн: баннер виден, меню продолжает работать', async () => {
    const { useOffline } = await import('../hooks/useOffline');
    vi.mocked(useOffline).mockReturnValue({ online: false, offlineMode: true });
    setup([]);
    expect(screen.getByTestId('screen-offline')).toBeTruthy();
    expect(screen.getByTestId('m-trip-menu')).toBeTruthy();
    vi.mocked(useOffline).mockReturnValue({ online: true, offlineMode: false });
  });
});

describe('TripMenuMobile — ручные позиции (k1687)', () => {
  it('позиция дня рисует блок «Добавлено к дню» с названием, количеством и удалением', () => {
    const { container, onDeleteManual } = setup([item()]);

    const block = container.querySelector('.m-trip-menu .manual-block');
    expect(block).not.toBeNull();
    expect(container.querySelector('.manual-h')?.textContent).toContain('Добавлено к дню');
    expect(container.querySelector('.manual-cnt')?.textContent).toBe('1');
    expect(container.querySelector('.manual-name')?.textContent).toBe('Арахис');
    // количество — как в макете: в учётной единице («0,2 кг»), без пересчёта в «200 г»
    expect(container.querySelector('.row-amt')?.textContent).toBe('0,2 кг');

    fireEvent.click(screen.getByLabelText('Удалить позицию: Арахис'));
    expect(onDeleteManual).toHaveBeenCalledWith('14', 'Арахис');
  });

  it('без позиций блока и строк нет (скрыт только когда позиций реально нет)', () => {
    const { container } = setup([]);
    expect(container.querySelector('.manual-block')).toBeNull();
    expect(container.querySelector('.manual-row')).toBeNull();
    expect(container.querySelector('.row-amt')).toBeNull();
  });

  it('позиция «на весь поход» (dayId null) рисуется в секции «На весь поход»', () => {
    const { container } = setup([item({ id: '15', dayId: null, ingredientName: 'Антисептик', unit: 'PCS', amount: 1 })]);

    const tripBlock = container.querySelector('.m-trip-menu .tripblock');
    expect(tripBlock).not.toBeNull();
    expect(tripBlock?.querySelector('.day-name')?.textContent).toBe('На весь поход');
    expect(tripBlock?.querySelector('.day-date')?.textContent).toBe('не привязано к дню');
    expect(tripBlock?.querySelector('.day-num')?.textContent).toBe('∑');
    expect(tripBlock?.querySelector('.manual-name')?.textContent).toBe('Антисептик');
    // в блоке дня её быть не должно — день рисует только свои позиции
    expect(container.querySelector('.m-trip-menu .day .manual-block')).toBeNull();
  });

  it('позиции дня и похода показываются раздельно и не дублируются', () => {
    const { container } = setup([
      item(),
      item({ id: '15', dayId: null, ingredientName: 'Антисептик', unit: 'PCS', amount: 1 }),
    ]);
    expect(container.querySelectorAll('.manual-block')).toHaveLength(2);
    expect(container.querySelector('.m-trip-menu .manual-block .manual-name')?.textContent).toBe('Арахис');
    expect(container.querySelector('.tripblock .manual-name')?.textContent).toBe('Антисептик');
  });

  it('блюдо: клик и Enter открывают состав, крестик удаляет блюдо', () => {
    const { props } = setup([]);
    const meal = screen.getByTestId('m-meal-row');
    fireEvent.click(meal);
    expect(props.onOpenComposition).toHaveBeenCalledWith('112', 'm1');
    fireEvent.keyDown(meal, { key: 'Enter' });
    expect(props.onOpenComposition).toHaveBeenCalledTimes(2);
    const del = screen.getByLabelText('Убрать Trail mix «Энергия»');
    // k1676 п.19: крестик приглушён (.meal-del) и НЕ открывает состав блюда.
    expect(del.className).toContain('meal-del');
    fireEvent.click(del);
    expect(props.onDeleteMeal).toHaveBeenCalledWith('112', 'm1', 'Trail mix «Энергия»', '2026-12-15');
    expect(props.onOpenComposition).toHaveBeenCalledTimes(2); // клик/Enter выше, крестик не добавил
  });

  it('кнопки «Добавить блюдо/продукт» передают день дальше', () => {
    const { props } = setup([]);
    fireEvent.click(screen.getByLabelText('Добавить блюдо в день 1'));
    expect(props.onAddMeal).toHaveBeenCalledWith({ dayId: '112', dayDate: '2026-12-15', dayIndex: 1 });
    fireEvent.click(screen.getByLabelText('Добавить продукт в день 1'));
    expect(props.onAddDayProduct).toHaveBeenCalledWith('112', '15 декабря');
  });

  it('день без данных похода пропускается (нет .day-wrap)', () => {
    const { container } = setup([], { ...trip, days: [] } as unknown as Trip);
    expect(container.querySelector('.day-wrap')).toBeNull();
  });
});
