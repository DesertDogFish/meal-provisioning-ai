import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { DateRange } from './DateRange';

function setup(overrides: Partial<Parameters<typeof DateRange>[0]> = {}) {
  const onStartDateChange = vi.fn();
  const onEndDateChange = vi.fn();
  const props = {
    startDate: '',
    endDate: '',
    onStartDateChange,
    onEndDateChange,
    ...overrides,
  };
  const view = render(<DateRange {...props} />);
  return { ...view, onStartDateChange, onEndDateChange, props };
}

const startInput = () => screen.getByLabelText('Дата начала');
const endInput = () => screen.getByLabelText('Дата окончания');

describe('DateRange (CR-3) — реальный компонент', () => {
  it('рендерит два поля; второе заблокировано и объяснено без даты начала', () => {
    setup();
    expect(startInput()).toBeInTheDocument();
    expect(endInput()).toBeDisabled();
    expect(screen.getByTestId('end-date-hint')).toHaveTextContent('Сначала укажите дату начала');
  });

  it('на маунте с началом и пустым концом подставляет конец = начало', () => {
    const { onEndDateChange } = setup({ startDate: '2026-05-12' });
    expect(onEndDateChange).toHaveBeenCalledWith('2026-05-12');
  });

  it('на маунте с обоими датами ничего не подставляет', () => {
    const { onEndDateChange } = setup({ startDate: '2026-05-12', endDate: '2026-05-15' });
    expect(onEndDateChange).not.toHaveBeenCalled();
  });

  it('второе поле получает min = началу и разблокируется', () => {
    setup({ startDate: '2026-05-12' });
    expect(endInput()).not.toBeDisabled();
    expect(endInput()).toHaveAttribute('min', '2026-05-12');
    expect(screen.getByTestId('end-date-hint')).toHaveStyle({ visibility: 'hidden' });
  });

  it('начало позже конца → конец подтягивается к началу', () => {
    const { onStartDateChange, onEndDateChange } = setup({ startDate: '2026-05-10', endDate: '2026-05-12' });
    fireEvent.change(startInput(), { target: { value: '15.05.2026' } });
    expect(onStartDateChange).toHaveBeenCalledWith('2026-05-15');
    expect(onEndDateChange).toHaveBeenCalledWith('2026-05-15');
  });

  it('начало раньше конца → конец не трогаем', () => {
    const { onStartDateChange, onEndDateChange } = setup({ startDate: '2026-05-10', endDate: '2026-05-20' });
    fireEvent.change(startInput(), { target: { value: '12.05.2026' } });
    expect(onStartDateChange).toHaveBeenCalledWith('2026-05-12');
    expect(onEndDateChange).not.toHaveBeenCalled();
  });

  it('пустой конец при непустом начале → конец = начало', () => {
    const { onStartDateChange, onEndDateChange } = setup({ startDate: '2026-05-10' });
    onEndDateChange.mockClear();
    fireEvent.change(startInput(), { target: { value: '12.05.2026' } });
    expect(onStartDateChange).toHaveBeenCalledWith('2026-05-12');
    expect(onEndDateChange).toHaveBeenCalledWith('2026-05-12');
  });

  it('очистка начала не трогает существующий конец', () => {
    const { onStartDateChange, onEndDateChange } = setup({ startDate: '2026-05-10', endDate: '2026-05-20' });
    fireEvent.change(startInput(), { target: { value: '' } });
    expect(onStartDateChange).toHaveBeenCalledWith('');
    expect(onEndDateChange).not.toHaveBeenCalled();
  });

  it('изменение конца отдаётся наверх', () => {
    const { onEndDateChange } = setup({ startDate: '2026-05-10' });
    fireEvent.change(endInput(), { target: { value: '20.05.2026' } });
    expect(onEndDateChange).toHaveBeenCalledWith('2026-05-20');
  });

  it('кастомные подписи и плейсхолдеры', () => {
    setup({ startLabel: 'С', endLabel: 'По', startPlaceholder: 'нач', endPlaceholder: 'кон' });
    expect(screen.getByLabelText('С')).toHaveAttribute('placeholder', 'нач');
    expect(screen.getByLabelText('По')).toHaveAttribute('placeholder', 'кон');
  });
});
