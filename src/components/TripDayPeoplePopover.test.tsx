/// <reference types="vitest/globals" />
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TripDayPeoplePopover } from './TripDayPeoplePopover';

afterEach(cleanup);

function setup(over: Partial<Parameters<typeof TripDayPeoplePopover>[0]> = {}) {
  const onChange = vi.fn();
  const onSave = vi.fn();
  render(<TripDayPeoplePopover dayId="112" dayNumber={2} people={4} onChange={onChange} onSave={onSave} {...over} />);
  return { onChange, onSave };
}

describe('k2938: чип «N чел» и поповер «Человек в дне»', () => {
  it('чип показывает число дня и открывает поповер с фокусом на «+»', () => {
    setup();
    expect(screen.getByTestId('m-people-chip-112').textContent).toBe('4 чел');
    fireEvent.click(screen.getByTestId('m-people-chip-112'));
    expect(screen.getByTestId('m-people-pop')).toBeTruthy();
    expect(screen.getByText('День 2')).toBeTruthy();
    expect(screen.getByTestId('m-people-val').textContent).toBe('4');
    expect(document.activeElement).toBe(screen.getByLabelText('Больше человек'));
  });

  it('степпер меняет черновик, «Сохранить» отдаёт число странице', async () => {
    const { onChange, onSave } = setup();
    fireEvent.click(screen.getByTestId('m-people-chip-112'));
    fireEvent.click(screen.getByLabelText('Больше человек'));
    fireEvent.click(screen.getByLabelText('Больше человек'));
    expect(screen.getByTestId('m-people-val').textContent).toBe('6');
    fireEvent.click(screen.getByText('Сохранить'));
    expect(onChange).toHaveBeenCalledWith('6');
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('112', 6));
    expect(screen.queryByTestId('m-people-pop')).toBeNull();
    // фокус вернулся на чип
    expect(document.activeElement).toBe(screen.getByTestId('m-people-chip-112'));
  });

  it('«Отмена» закрывает без сохранения и не меняет число', () => {
    const { onChange, onSave } = setup();
    fireEvent.click(screen.getByTestId('m-people-chip-112'));
    fireEvent.click(screen.getByLabelText('Больше человек'));
    fireEvent.click(screen.getByText('Отмена'));
    expect(onChange).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByTestId('m-people-pop')).toBeNull();
  });

  it('Esc и тап вне поповера закрывают без сохранения', () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByTestId('m-people-chip-112'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('m-people-pop')).toBeNull();
    fireEvent.click(screen.getByTestId('m-people-chip-112'));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId('m-people-pop')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('границы 1…20: на краях кнопки неактивны', () => {
    setup({ people: 20 });
    fireEvent.click(screen.getByTestId('m-people-chip-112'));
    expect((screen.getByLabelText('Больше человек') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText('Меньше человек') as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    setup({ people: 1 });
    fireEvent.click(screen.getByTestId('m-people-chip-112'));
    expect((screen.getByLabelText('Меньше человек') as HTMLButtonElement).disabled).toBe(true);
  });
});
