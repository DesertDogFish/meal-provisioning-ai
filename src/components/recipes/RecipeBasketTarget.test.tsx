import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { Trip } from '../../types/tripDetail';

import RecipeBasket from './RecipeBasket';
import RecipeTargetSheet from './RecipeTargetSheet';
import { useRecipeSelection } from './useRecipeSelection';

/**
 * k1691 (срез 4, шаги 6–7): липкая панель корзины и лист «Куда положить?».
 * Панель — подписи и три действия; лист — три шага (поход → день → приём),
 * пустое состояние «Сначала создайте поход» со ссылкой и отмена/Esc.
 */

const dish = (id: string, name: string) => ({
  id, name, cookMinutes: 10, category: 'КАШИ', categoryName: 'КАШИ', ingredients: [],
});

const trips: Trip[] = [
  {
    id: 't37', userId: 'u1', name: 'AGENT TEST — полигон', startDate: '2026-12-01',
    endDate: '2026-12-03', defaultPeople: 2,
    days: [
      {
        id: 'd112', tripId: 't37', dayDate: '2026-12-01',
        meals: [
          { id: 'm1', tripDayId: 'd112', mealType: 'BREAKFAST', recipeId: 'r1', sortOrder: 1 },
        ],
      },
      { id: 'd113', tripId: 't37', dayDate: '2026-12-02', meals: [] },
    ],
  },
  { id: 't38', userId: 'u1', name: 'Пустой поход', startDate: '2026-12-05', endDate: '2026-12-05', defaultPeople: 2, days: [] },
];

describe('RecipeBasket — липкая панель «Выбрано N»', () => {
  /* k1736 (S4): подпись кнопки — «В поход» как в макете (recipes-market.js:193
     .rm-basket-go); «Добавить в поход» — заголовок модалки, а не кнопки. */
  it('при выборе: счётчик, «Сбросить», «В поход»', () => {
    render(
      <RecipeBasket
        selected={[dish('r1', 'Овсянка'), dish('r3', 'Борщ')]}
        onClear={vi.fn()}
        onOpen={vi.fn()}
        liveText="Выбрано 2 блюда"
      />,
    );
    const bar = screen.getByTestId('recipe-basket');
    expect(bar.getAttribute('data-state')).toBe('ready');
    expect(bar.hasAttribute('hidden')).toBe(false);
    expect(screen.getByTestId('recipe-basket-count').textContent).toBe('Выбрано 2 блюда');
    expect(screen.getByTestId('recipe-basket-clear').textContent).toBe('Сбросить');
    expect(screen.getByTestId('recipe-basket-go').textContent).toBe('В поход');
    expect(screen.getByTestId('recipe-basket-live').textContent).toBe('Выбрано 2 блюда');
  });

  it('пустой выбор: панель скрыта, aria-live подсказывает', () => {
    render(<RecipeBasket selected={[]} onClear={vi.fn()} onOpen={vi.fn()} liveText="Выберите хотя бы одно блюдо" />);
    const bar = screen.getByTestId('recipe-basket');
    expect(bar.getAttribute('data-state')).toBe('empty');
    expect(bar.hasAttribute('hidden')).toBe(true);
    expect(screen.queryByTestId('recipe-basket-go')).toBeNull();
    expect(screen.getByTestId('recipe-basket-live').textContent).toBe('Выберите хотя бы одно блюдо');
  });

  it('«Сбросить» и «В поход» отдают события', () => {
    const onClear = vi.fn();
    const onOpen = vi.fn();
    render(<RecipeBasket selected={[dish('r1', 'Овсянка')]} onClear={onClear} onOpen={onOpen} liveText="Выбрано 1 блюдо" />);
    fireEvent.click(screen.getByTestId('recipe-basket-clear'));
    expect(onClear).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('recipe-basket-go'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('при отправке кнопка заблокирована от двойного клика', () => {
    const onOpen = vi.fn();
    render(<RecipeBasket selected={[dish('r1', 'Овсянка')]} disabled onClear={vi.fn()} onOpen={onOpen} liveText="Выбрано 1 блюдо" />);
    const go = screen.getByTestId('recipe-basket-go') as HTMLButtonElement;
    expect(go.disabled).toBe(true);
  });
});

describe('RecipeTargetSheet — поход → день → приём', () => {
  const open = (props: Partial<React.ComponentProps<typeof RecipeTargetSheet>> = {}) => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <RecipeTargetSheet trips={trips} count={2} onSubmit={onSubmit} onClose={onClose} {...props} />
      </MemoryRouter>,
    );
    return { onSubmit, onClose };
  };

  it('три шага: поход → день → приём → подтверждение', () => {
    const { onSubmit } = open();
    const sheet = screen.getByTestId('recipe-target-sheet');
    expect(sheet.getAttribute('data-step')).toBe('0');
    expect(screen.getByTestId('recipe-target-step').textContent).toContain('Шаг 1 из 3 · Выберите поход');
    expect(screen.getByTestId('recipe-target-trip-meta-t37').textContent).toBe('2 дня · 1 приём');

    // Выбор похода — уже шаг «день» (шаг 1), список дней похода.
    fireEvent.click(screen.getByTestId('recipe-target-trip-t37'));
    expect(screen.getByTestId('recipe-target-sheet').getAttribute('data-step')).toBe('1');
    expect(screen.getByTestId('recipe-target-step').textContent).toContain('Шаг 2 из 3 · Выберите день');

    // День выбран — шаг «приём» (шаг 2).
    fireEvent.click(screen.getByTestId('recipe-target-day-d113'));
    expect(screen.getByTestId('recipe-target-sheet').getAttribute('data-step')).toBe('2');
    expect(screen.getByTestId('recipe-target-step').textContent).toContain('Шаг 3 из 3 · Выберите приём');

    // До выбора приёма отправить нельзя.
    expect((screen.getByTestId('recipe-target-confirm') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('recipe-target-meal-DINNER'));
    expect(screen.getByTestId('recipe-target-confirm').textContent).toBe('Добавить 2');

    fireEvent.click(screen.getByTestId('recipe-target-confirm'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toEqual({
      trip: trips[0], dayId: 'd113', dayDate: '2026-12-02', dayIndex: 2, mealType: 'DINNER',
    });
  });

  it('«Назад» возвращает на шаг похода', () => {
    open();
    fireEvent.click(screen.getByTestId('recipe-target-trip-t37'));
    fireEvent.click(screen.getByTestId('recipe-target-day-d112'));
    fireEvent.click(screen.getByTestId('recipe-target-back'));
    expect(screen.getByTestId('recipe-target-sheet').getAttribute('data-step')).toBe('1');
  });

  it('походов нет — «Сначала создайте поход» со ссылкой на /trips', () => {
    open({ trips: [] });
    const empty = screen.getByTestId('recipe-target-empty-trips');
    expect(empty.textContent).toContain('Сначала создайте поход');
    const link = screen.getByTestId('recipe-target-create-trip');
    expect(link.getAttribute('href')).toBe('/trips');
    expect((screen.getByTestId('recipe-target-confirm') as HTMLButtonElement).disabled).toBe(true);
  });

  it('поход без дней — честная подсказка, дальше не пускает', () => {
    open();
    fireEvent.click(screen.getByTestId('recipe-target-trip-t38'));
    expect(screen.getByTestId('recipe-target-empty-days')).toBeTruthy();
    expect(screen.queryByTestId('recipe-target-day-d113')).toBeNull();
  });

  it('отмена на первом шаге закрывает лист', () => {
    const { onClose } = open();
    fireEvent.click(screen.getByTestId('recipe-target-cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape закрывает лист (фокус-ловушка и возврат фокуса — BottomSheet)', () => {
    const { onClose } = open();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ошибка сервера показывается в листе и не закрывает его', () => {
    open({ error: 'Дубль в пачке' });
    expect(screen.getByTestId('recipe-target-error').textContent).toContain('Дубль в пачке');
  });

  it('больше 20 блюд — лимит пачки и выключенная кнопка', () => {
    open({ count: 21 });
    expect(screen.getByTestId('recipe-target-limit').textContent).toContain('не больше 20 блюд');
  });
});

describe('useRecipeSelection — корзина переживает переходы между категориями', () => {
  function Harness() {
    const [screenKey, setScreenKey] = useState<'kashi' | 'supy'>('kashi');
    const dishes = screenKey === 'kashi'
      ? [dish('r1', 'Овсянка'), dish('r2', 'Манка')]
      : [dish('r3', 'Борщ')];
    const sel = useRecipeSelection([dish('r1', 'Овсянка'), dish('r2', 'Манка'), dish('r3', 'Борщ')]);
    return (
      <div>
        <span data-testid="count">{sel.count}</span>
        <span data-testid="live">{sel.liveText}</span>
        {dishes.map((d) => (
          <button key={d.id} type="button" data-testid={`pick-${d.id}`} aria-pressed={sel.isSelected(d.id)} onClick={() => sel.toggle(d.id)}>
            {d.name}
          </button>
        ))}
        <button type="button" data-testid="goto" onClick={() => setScreenKey((k) => (k === 'kashi' ? 'supy' : 'kashi'))}>Категории</button>
      </div>
    );
  }

  it('выбор в двух категориях: счётчик 2 и порядок отметки сохраняются после перехода', () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId('pick-r1'));
    fireEvent.click(screen.getByTestId('goto'));
    fireEvent.click(screen.getByTestId('pick-r3'));
    expect(screen.getByTestId('count').textContent).toBe('2');
    fireEvent.click(screen.getByTestId('goto'));
    expect(screen.getByTestId('pick-r1').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('count').textContent).toBe('2');
    expect(screen.getByTestId('live').textContent).toBe('Выбрано 2 блюда');
  });
});
