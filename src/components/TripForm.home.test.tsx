import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TripForm, addDays, isoToday } from './TripForm';

describe('TripForm: домашний режим', () => {
  it('по умолчанию поход: людей 4, режим «Поход»', () => {
    render(<TripForm onSubmit={vi.fn()} onCancel={() => {}} />);
    expect(screen.getByRole('button', { name: 'Поход' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('Человек') as HTMLInputElement).value).toBe('4');
  });

  it('«Дом» подставляет 2 человека и неделю, отправляет kind=HOME', async () => {
    const onSubmit = vi.fn();
    render(<TripForm onSubmit={onSubmit} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Дом' }));
    expect((screen.getByLabelText('Человек') as HTMLInputElement).value).toBe('2');
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'Домашняя неделя' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать поход' }));
    // waitFor доводит асинхронный submitting до конца: без него React ругался act(...)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    const data = onSubmit.mock.calls[0][0];
    expect(data.kind).toBe('HOME');
    expect(data.defaultPeople).toBe(2);
    expect(data.startDate).toBe(isoToday());
    expect(data.endDate).toBe(addDays(isoToday(), 7));
  });

  it('возврат в «Поход» не затирает уже введённое', () => {
    render(<TripForm onSubmit={vi.fn()} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Дом' }));
    fireEvent.click(screen.getByRole('button', { name: 'Поход' }));
    expect(screen.getByRole('button', { name: 'Поход' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('Человек') as HTMLInputElement).value).toBe('2');
  });
});
