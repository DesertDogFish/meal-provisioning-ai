import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { NumberField, adaptiveStep } from './NumberField';

describe('NumberField Component', () => {
  it('renders input with placeholder', () => {
    render(
      <NumberField
        value={null}
        onCommit={() => {}}
        placeholder="= план"
      />
    );
    
    const input = screen.getByPlaceholderText('= план');
    expect(input).toBeInTheDocument();
  });

  it('displays value when provided', () => {
    render(
      <NumberField
        value={100}
        onCommit={() => {}}
      />
    );
    
    const input = screen.getByDisplayValue('100');
    expect(input).toBeInTheDocument();
  });

  it('calls onCommit with null when input is cleared', () => {
    const onCommit = vi.fn();
    
    render(
      <NumberField
        value={100}
        onCommit={onCommit}
      />
    );
    
    const input = screen.getByDisplayValue('100');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    
    expect(onCommit).toHaveBeenCalledWith(null);
  });

  it('calls onCommit with parsed value on blur', () => {
    const onCommit = vi.fn();
    
    render(
      <NumberField
        value={null}
        onCommit={onCommit}
        ariaLabel="Test input"
      />
    );
    
    // type=number имеет роль spinbutton, не textbox
    const input = screen.getByRole('spinbutton', { name: 'Test input' });
    fireEvent.change(input, { target: { value: '250.5' } });
    fireEvent.blur(input);
    
    expect(onCommit).toHaveBeenCalledWith(250.5);
  });

  it('calls onCommit with parsed value on Enter key', () => {
    const onCommit = vi.fn();
    
    render(
      <NumberField
        value={null}
        onCommit={onCommit}
        ariaLabel="Test input"
      />
    );
    
    const input = screen.getByRole('spinbutton', { name: 'Test input' });
    fireEvent.change(input, { target: { value: '300' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    
    expect(onCommit).toHaveBeenCalledWith(300);
  });

  it('respects min value', () => {
    const onCommit = vi.fn();
    
    render(
      <NumberField
        value={null}
        onCommit={onCommit}
        min={0}
        ariaLabel="Test input"
      />
    );
    
    const input = screen.getByRole('spinbutton', { name: 'Test input' });
    fireEvent.change(input, { target: { value: '-5' } });
    fireEvent.blur(input);
    
    expect(onCommit).toHaveBeenCalledWith(0);
  });

  it('respects maxDecimals', () => {
    const onCommit = vi.fn();
    
    render(
      <NumberField
        value={null}
        onCommit={onCommit}
        maxDecimals={2}
        ariaLabel="Test input"
      />
    );
    
    const input = screen.getByRole('spinbutton', { name: 'Test input' });
    fireEvent.change(input, { target: { value: '123.456789' } });
    fireEvent.blur(input);
    
    expect(onCommit).toHaveBeenCalledWith(123.46);
  });

  it('applies size="sm" class', () => {
    const { container } = render(
      <NumberField
        value={null}
        onCommit={() => {}}
        size="sm"
      />
    );
    
    const wrapper = container.querySelector('.nf-sm');
    expect(wrapper).toBeInTheDocument();
  });

  it('applies testId to wrapper', () => {
    render(
      <NumberField
        value={null}
        onCommit={() => {}}
        testId="custom-test-id"
      />
    );
    
    const wrapper = screen.getByTestId('custom-test-id-wrap');
    expect(wrapper).toBeInTheDocument();
  });

  it('applies ariaLabel to input', () => {
    render(
      <NumberField
        value={null}
        onCommit={() => {}}
        ariaLabel="Custom label"
      />
    );
    
    const input = screen.getByLabelText('Custom label');
    expect(input).toBeInTheDocument();
  });
});

// Fix-3 (п.2): блокировка ввода — чек не вводится до подтверждения закупки
describe('NumberField — disabled (Fix-3)', () => {
  it('disabled блокирует input и обе кнопки степпера', () => {
    const { getByLabelText, getByTestId } = render(
      <NumberField value={100} onCommit={() => {}} disabled testId="nf-x" ariaLabel="Сумма" />
    );
    expect((getByLabelText('Сумма') as HTMLInputElement).disabled).toBe(true);
    expect((getByLabelText('Уменьшить') as HTMLButtonElement).disabled).toBe(true);
    expect((getByLabelText('Увеличить') as HTMLButtonElement).disabled).toBe(true);
    expect(getByTestId('nf-x-wrap').className).toContain('nf-disabled');
  });
});

describe('NumberField — компактный размер sm (Fix-10, п.3)', () => {
  it('size="sm" добавляет класс nf-sm (CSS делает поле 28px — вровень с compact-input)', () => {
    const { container } = render(<NumberField value={null} onCommit={() => {}} size="sm" testId="nf-sm" />);
    const wrap = container.querySelector('.nf');
    expect(wrap?.className).toContain('nf-sm');
  });

  it('без size — прежний md (класс nf-sm отсутствует)', () => {
    const { container } = render(<NumberField value={null} onCommit={() => {}} testId="nf-md" />);
    expect(container.querySelector('.nf')?.className).not.toContain('nf-sm');
  });
});
// k786: покрытие до per-file 80% — шаг/кнопки/клавиши/черновик (было 74.19% строк).
describe('NumberField — шаг, степперы и клавиши (k786)', () => {
  it('adaptiveStep: порядок данных − 1 (null, сотни, доли, ноль)', () => {
    expect(adaptiveStep(null)).toBe(1);
    expect(adaptiveStep(undefined)).toBe(1);
    expect(adaptiveStep(100)).toBe(10);
    expect(adaptiveStep(0.5)).toBe(0.01);
    expect(adaptiveStep(0.005)).toBe(0.0001);
    expect(adaptiveStep(0)).toBe(0);
    expect(adaptiveStep(-50)).toBe(0);
  });

  it('кнопки −/+ двигают значение на шаг, шаг печатается в title', () => {
    const onCommit = vi.fn();
    render(<NumberField value={100} onCommit={onCommit} ariaLabel="Кол-во" />);
    expect(screen.getByLabelText('Увеличить').getAttribute('title')).toBe('+10');
    expect(screen.getByLabelText('Уменьшить').getAttribute('title')).toBe('−10');

    fireEvent.click(screen.getByLabelText('Увеличить'));
    expect(onCommit).toHaveBeenCalledWith(110);

    fireEvent.click(screen.getByLabelText('Уменьшить'));
    expect(onCommit).toHaveBeenLastCalledWith(90);
  });

  it('шаг считается от stepRef при пустом value, minStep поднимает нижнюю границу', () => {
    const onCommit = vi.fn();
    render(
      <NumberField value={null} onCommit={onCommit} stepRef={0.5} minStep={0.1} ariaLabel="Граммы" />
    );
    // adaptiveStep(0.5) = 0.01, но minStep=0.1 выше → шаг 0.1
    expect(screen.getByLabelText('Увеличить').getAttribute('title')).toBe('+0.1');
    fireEvent.click(screen.getByLabelText('Увеличить'));
    // база при null — stepRef (0.5)
    expect(onCommit).toHaveBeenCalledWith(0.6);
  });

  it('ArrowUp/ArrowDown двигают значение и подавляют прокрутку страницы', () => {
    const onCommit = vi.fn();
    render(<NumberField value={20} onCommit={onCommit} ariaLabel="Кол-во" />);
    const input = screen.getByRole('spinbutton', { name: 'Кол-во' });

    // adaptiveStep(20) = 1 (порядок данных − 1)
    const up = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true });
    input.dispatchEvent(up);
    expect(up.defaultPrevented).toBe(true);
    expect(onCommit).toHaveBeenCalledWith(21);

    const down = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    input.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(onCommit).toHaveBeenLastCalledWith(19);
  });

  it('noSteppers прячет кнопки −/+ (ввод суммы чека прямо в строке)', () => {
    render(<NumberField value={null} onCommit={() => {}} noSteppers testId="nf-nostep" />);
    expect(screen.queryByLabelText('Увеличить')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Уменьшить')).not.toBeInTheDocument();
    expect(screen.getByTestId('nf-nostep')).toBeInTheDocument();
  });

  it('нечисловой ввод откатывает черновик к value и НЕ коммитит', () => {
    const onCommit = vi.fn();
    // type=number сам отбрасывает мусор в happy-dom, поэтому берём text-режим
    render(<NumberField value={42} onCommit={onCommit} ariaLabel="Кол-во" inputType="text" />);
    const input = screen.getByRole('textbox', { name: 'Кол-во' }) as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'abc' } });
    expect(input.value).toBe('abc');
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
    expect(input.value).toBe('42');
  });

  it('запятая как десятичный разделитель', () => {
    const onCommit = vi.fn();
    render(<NumberField value={null} onCommit={onCommit} ariaLabel="Кол-во" />);
    const input = screen.getByRole('spinbutton', { name: 'Кол-во' });
    fireEvent.change(input, { target: { value: '12,5' } });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledWith(12.5);
  });

  it('смена value извне обновляет черновик', () => {
    const { rerender } = render(<NumberField value={1} onCommit={() => {}} ariaLabel="Кол-во" />);
    const input = screen.getByRole('spinbutton', { name: 'Кол-во' }) as HTMLInputElement;
    expect(input.value).toBe('1');

    rerender(<NumberField value={null} onCommit={() => {}} ariaLabel="Кол-во" />);
    expect(input.value).toBe('');
    rerender(<NumberField value={7} onCommit={() => {}} ariaLabel="Кол-во" />);
    expect(input.value).toBe('7');
  });

  it('inputType="text" даёт textbox (кнопка «Готово» на Android) + autoFocus', () => {
    render(
      // eslint-disable-next-line jsx-a11y-x/no-autofocus -- k786: проверяем сам пропс autoFocus
      <NumberField value={null} onCommit={() => {}} ariaLabel="Сумма" inputType="text" autoFocus />
    );
    const input = screen.getByRole('textbox', { name: 'Сумма' });
    expect(input).toHaveAttribute('inputmode', 'decimal');
    expect(document.activeElement).toBe(input);
  });

  it('Enter уводит фокус из поля (клавиатура закрывается)', () => {
    const onCommit = vi.fn();
    render(<NumberField value={null} onCommit={onCommit} ariaLabel="Сумма" />);
    const input = screen.getByRole('spinbutton', { name: 'Сумма' });
    input.focus();
    fireEvent.change(input, { target: { value: '5' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith(5);
    expect(document.activeElement).not.toBe(input);
  });
});

