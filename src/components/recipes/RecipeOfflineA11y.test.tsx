import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { Trip } from '../../types/tripDetail';

import DishCard from './DishCard';
import RecipeTargetSheet from './RecipeTargetSheet';

/**
 * k1691 (срез 5, шаг 9): офлайн/ошибки/a11y витрины.
 *  - картинка не загрузилась → иллюстрация макета + подпись «Фото недоступно»;
 *  - список походов не пришёл без кэша → «Нет сети» + «Повторить», а не «Создайте поход»;
 *  - пустой выбор и отмена листа не ломают сценарий;
 *  - кнопка подтверждения не нажимается дважды во время отправки.
 */

const dish = (id: string, imageUrl: string | null = null) => ({
  id, name: `Блюдо ${id}`, cookMinutes: 10, category: 'КАШИ', categoryName: 'КАШИ',
  imageUrl, ingredients: [],
});

const trips: Trip[] = [{
  id: 't37', userId: 'u1', name: 'AGENT TEST — полигон', startDate: '2026-12-01',
  endDate: '2026-12-01', defaultPeople: 2,
  days: [{ id: 'd112', tripId: 't37', dayDate: '2026-12-01', meals: [] }],
}];

const openSheet = (props: Partial<React.ComponentProps<typeof RecipeTargetSheet>> = {}) => {
  const onSubmit = vi.fn();
  const onClose = vi.fn();
  const onRetry = vi.fn();
  render(
    <MemoryRouter>
      <RecipeTargetSheet
        trips={trips} count={2} onSubmit={onSubmit} onClose={onClose} onRetry={onRetry} {...props}
      />
    </MemoryRouter>,
  );
  return { onSubmit, onClose, onRetry };
};

describe('DishCard — картинка не загрузилась (шаг 9)', () => {
  it('битый URL: рендерится иллюстрация макета с подписью, а не битая <img>', () => {
    render(<MemoryRouter><DishCard dish={dish('r1', 'https://broken/x.png')} /></MemoryRouter>);
    const img = screen.getByTestId('dish-card-image-r1');
    fireEvent.error(img);

    expect(screen.queryByTestId('dish-card-image-r1')).toBeNull();
    expect(screen.getByTestId('dish-card-art-r1')).toBeTruthy();
    expect(screen.getByTestId('dish-card-art-r1').textContent).toContain('Фото недоступно');
  });

  it('картинки нет вовсе — иллюстрация без ложной подписи об ошибке', () => {
    render(<MemoryRouter><DishCard dish={dish('r2')} /></MemoryRouter>);
    const art = screen.getByTestId('dish-card-art-r2');
    expect(art.textContent).toBe('');
    expect(screen.queryByText('Фото недоступно')).toBeNull();
  });

  it('рабочая картинка остаётся картинкой', () => {
    render(<MemoryRouter><DishCard dish={dish('r3', 'https://ok/x.png')} /></MemoryRouter>);
    expect(screen.getByTestId('dish-card-image-r3')).toBeTruthy();
    expect(screen.queryByTestId('dish-card-art-r3')).toBeNull();
  });

  it('выбор и «Подробнее» — соседние цели карточки, арт ведёт в деталь', () => {
    const onToggle = vi.fn();
    render(<MemoryRouter><DishCard dish={dish('r4')} onToggle={onToggle} selected /></MemoryRouter>);
    expect(screen.getByTestId('dish-select-r4').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('dish-select-r4').textContent).toBe('Выбрано');
    fireEvent.click(screen.getByLabelText('Подробнее о блюде «Блюдо r4»'));
    expect(onToggle).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('dish-select-r4'));
    expect(onToggle).toHaveBeenCalledWith('r4');
  });
});

describe('RecipeTargetSheet — офлайн (шаг 9)', () => {
  it('сеть упала, кэша нет: «Нет сети» + «Повторить», а не «Сначала создайте поход»', () => {
    const { onRetry } = openSheet({ trips: null, offline: true });
    const state = screen.getByTestId('recipe-target-offline');
    expect(state.textContent).toContain('Нет сети');
    expect(screen.queryByTestId('recipe-target-empty-trips')).toBeNull();
    fireEvent.click(screen.getByTestId('recipe-target-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('кэш есть — лист работает по копии, офлайн-состояния нет', () => {
    openSheet({ trips, offline: false });
    expect(screen.queryByTestId('recipe-target-offline')).toBeNull();
    expect(screen.getByTestId('recipe-target-trip-t37')).toBeTruthy();
  });

  it('пока грузится — «Загрузка походов…», без пустого состояния', () => {
    openSheet({ trips: null, loading: true });
    expect(screen.getByText('Загрузка походов…')).toBeTruthy();
    expect(screen.queryByTestId('recipe-target-offline')).toBeNull();
    expect(screen.queryByTestId('recipe-target-empty-trips')).toBeNull();
  });
});

describe('RecipeTargetSheet — пустой выбор и отмена (шаг 9)', () => {
  it('пустой выбор: нет кнопки «Добавить N», есть «Отмена»', () => {
    openSheet({ count: 0 });
    expect(screen.queryByTestId('recipe-target-confirm')).toBeNull();
    expect(screen.getByTestId('recipe-target-cancel')).toBeTruthy();
  });

  it('отмена на шаге похода закрывает лист, отправки нет', () => {
    const { onClose, onSubmit } = openSheet();
    fireEvent.click(screen.getByTestId('recipe-target-cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('во время отправки подтверждение заблокировано и подписано', () => {
    openSheet({ submitting: true });
    const confirm = screen.getByTestId('recipe-target-confirm') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(confirm.textContent).toBe('Добавляем…');
  });
});
