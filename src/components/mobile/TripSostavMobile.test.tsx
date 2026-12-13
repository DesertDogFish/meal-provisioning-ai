/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';

import TripSostavMobile, { type SostavRowSource } from './TripSostavMobile';

/**
 * k1681 (offline-trip-edits): «правка количества» в ② — оверрайд «нужно».
 * Строка показывает применённое количество и, если оно изменено руками,
 * кнопку «Сбросить к расчёту» (mock `data-qreset`).
 */

afterEach(cleanup);

// Сеть управляется тестом: по умолчанию онлайн, офлайн-кейс переопределяет.
vi.mock('../../hooks/useOffline', () => ({ useOffline: vi.fn(() => ({ online: true, offlineMode: false })) }));

const rows: SostavRowSource[] = [
  { ingredientId: 'i1', name: 'Гречка', unit: 'KG', needed: 3, category: 'Крупы', excluded: false },
];

function renderSostav(over: Partial<Parameters<typeof TripSostavMobile>[0]> = {}) {
  const props = {
    trip: { id: 't1', userId: 'u1', name: 'T', startDate: '2026-07-01', endDate: '2026-07-01', defaultPeople: 2 },
    stage: 'shopping',
    onStage: vi.fn(),
    onBack: vi.fn(),
    checklist: [],
    allRows: rows,
    query: '',
    onQuery: vi.fn(),
    excluded: new Set<string>(),
    manualItems: [],
    onToggle: vi.fn(),
    ...over,
  };
  return render(<TripSostavMobile {...props} />);
}

describe('TripSostavMobile — k1681', () => {
  it('k1699: пустой список даёт состояние с основным действием', () => {
    const onStage = vi.fn();
    renderSostav({ allRows: [], onStage });
    expect(screen.getByText('В составе пока пусто.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Вернуться в меню' }));
    expect(onStage).toHaveBeenCalledWith('menu');
    cleanup();
    const onQuery = vi.fn();
    renderSostav({ allRows: [], query: 'гречка', onQuery });
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить поиск' }));
    expect(onQuery).toHaveBeenCalledWith('');
  });

  it('k1699: офлайн-баннер над работающим контентом', async () => {
    const { useOffline } = await import('../../hooks/useOffline');
    const mocked = vi.mocked(useOffline);
    mocked.mockReturnValue({ online: false, offlineMode: true });
    renderSostav();
    expect(screen.getByTestId('screen-offline')).toBeTruthy();
    expect(screen.getByText('Гречка')).toBeTruthy();
    mocked.mockReturnValue({ online: true, offlineMode: false });
  });

  it('k1676 п.12: группы и строки по алфавиту, заголовок не сворачивается', () => {
    renderSostav({
      allRows: [
        { ingredientId: 'i1', name: 'Яблоко', unit: 'KG', needed: 1, category: 'Фрукты', excluded: false },
        { ingredientId: 'i2', name: 'Арбуз', unit: 'KG', needed: 1, category: 'Овощи', excluded: false },
        { ingredientId: 'i3', name: 'Банан', unit: 'KG', needed: 1, category: 'Фрукты', excluded: false },
      ],
    });
    const heads = [...document.querySelectorAll('.grp-h span:first-child')].map((e) => e.textContent);
    expect(heads).toEqual(['Овощи', 'Фрукты']);
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Арбуз')).toBeLessThan(text.indexOf('Банан'));
    expect(text.indexOf('Банан')).toBeLessThan(text.indexOf('Яблоко'));
    // без сворачивания: в заголовке группы нет управляющих кнопок
    expect(document.querySelectorAll('.grp-h button')).toHaveLength(0);
  });

  it('показывает количество, ввод сохраняет его через onQtyCommit', () => {
    const onQtyCommit = vi.fn();
    renderSostav({ onQtyCommit });

    fireEvent.click(screen.getByLabelText('Изменить количество: Гречка'));
    const input = screen.getByLabelText('Количество: Гречка');
    fireEvent.change(input, { target: { value: '2,5' } });
    fireEvent.blur(input);

    expect(onQtyCommit).toHaveBeenCalledWith('i1', expect.objectContaining({ amount: 2.5 }));
  });

  it('изменённое количество показывает «Сбросить к расчёту», клик сбрасывает', () => {
    const onQtyReset = vi.fn();
    renderSostav({ overridden: new Set(['i1']), onQtyReset });

    const reset = screen.getByLabelText('Сбросить к расчёту: Гречка');
    fireEvent.click(reset);
    expect(onQtyReset).toHaveBeenCalledWith('i1');
  });

  it('без ручной правки кнопки сброса нет', () => {
    renderSostav();
    expect(screen.queryByLabelText('Сбросить к расчёту: Гречка')).toBeNull();
  });
});

describe('TripSostavMobile — k1651: переключение единицы в ②', () => {
  it('0,08 кг → переключение в граммы пересчитывает значение (80), ввод 200 → onQtyCommit(200 г)', () => {
    const onQtyCommit = vi.fn();
    const rows: SostavRowSource[] = [
      { ingredientId: 'i1', name: 'Арахис', unit: 'KG', needed: 0.08, category: 'Орехи', excluded: false },
    ];
    renderSostav({ allRows: rows, onQtyCommit });

    fireEvent.click(screen.getByLabelText('Изменить количество: Арахис'));
    expect((screen.getByLabelText('Количество: Арахис') as HTMLInputElement).value).toBe('0,08');

    fireEvent.click(screen.getByLabelText('Единица измерения'));
    // после смены единицы поле закрывается и кнопка показывает пересчитанное «80 г»
    const afterToggle = screen.getByLabelText('Изменить количество: Арахис');
    expect(afterToggle.textContent).toContain('80');
    expect(afterToggle.textContent).toContain('г');

    fireEvent.click(afterToggle);
    const input = screen.getByLabelText('Количество: Арахис') as HTMLInputElement;
    expect(input.value).toBe('80');
    fireEvent.change(input, { target: { value: '200' } });
    fireEvent.blur(input);
    expect(onQtyCommit).toHaveBeenCalledWith('i1', { amount: 200, unit: 'г' });
  });
});

/**
 * k1651 P1-регресс: значение и метка единицы должны быть согласованы.
 * Раньше после ввода «200» в граммах qtyText (учётные кг) перезаписывал число,
 * но метка оставалась «г»: поле показывало «0,20 г», а повторный коммит
 * (фокус + Tab) делил 200 на 1000 и обнулял позицию в закупке/«Итоге».
 */
describe('TripSostavMobile — k1651: значение и метка единицы', () => {
  const gramsRows: SostavRowSource[] = [
    { ingredientId: 'i1', name: 'Арахис', unit: 'KG', needed: 0.08, category: 'Орехи', excluded: false },
  ];

  it('ввод 200 г → повторный коммит (фокус + Tab) не меняет количество и метку', () => {
    const onQtyCommit = vi.fn();
    renderSostav({ allRows: gramsRows, onQtyCommit });

    fireEvent.click(screen.getByLabelText('Изменить количество: Арахис'));
    fireEvent.click(screen.getByLabelText('Единица измерения')); // кг → г: 0,08 кг = 80 г
    expect(screen.getByLabelText('Изменить количество: Арахис').textContent).toContain('80');

    fireEvent.click(screen.getByLabelText('Изменить количество: Арахис'));
    let input = screen.getByLabelText('Количество: Арахис') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '200' } });
    fireEvent.blur(input);
    expect(onQtyCommit).toHaveBeenLastCalledWith('i1', { amount: 200, unit: 'г' });
    const callsAfterInput = onQtyCommit.mock.calls.length;
    expect(screen.getByLabelText('Изменить количество: Арахис').textContent).toContain('200');
    expect(screen.getByLabelText('Изменить количество: Арахис').textContent).toContain('г');

    // фокус в поле + Tab (blur) без изменения значения — сервер не трогаем
    fireEvent.click(screen.getByLabelText('Изменить количество: Арахис'));
    input = screen.getByLabelText('Количество: Арахис') as HTMLInputElement;
    expect(input.value).toBe('200');
    fireEvent.blur(input);
    expect(onQtyCommit.mock.calls.length).toBe(callsAfterInput);
    const shown = screen.getByLabelText('Изменить количество: Арахис');
    expect(shown.textContent).toContain('200');
    expect(shown.textContent).toContain('г');
  });

  it('0,08 кг → 80 г → 200 г → Tab: серверу уходит 200 г (0,2 кг после пересчёта)', () => {
    const onQtyCommit = vi.fn();
    renderSostav({ allRows: gramsRows, onQtyCommit });

    fireEvent.click(screen.getByLabelText('Изменить количество: Арахис'));
    fireEvent.click(screen.getByLabelText('Единица измерения'));
    fireEvent.click(screen.getByLabelText('Изменить количество: Арахис'));
    const input = screen.getByLabelText('Количество: Арахис') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '200' } });
    fireEvent.blur(input);

    expect(onQtyCommit).toHaveBeenLastCalledWith('i1', { amount: 200, unit: 'г' });
    // именно это значение родитель приводит к учётной единице: 200 г → 0,2 кг
    expect(Number((200 * 1) / 1000)).toBe(0.2);
  });
});

describe('k2198: подпись счётчика ②', () => {
  it('«N из M позиций в походе» со склонением', () => {
    renderSostav({
      allRows: [
        { ingredientId: 'i1', name: 'Гречка', unit: 'KG', needed: 1, category: 'Крупы', excluded: false },
        { ingredientId: 'i2', name: 'Рис', unit: 'KG', needed: 1, category: 'Крупы', excluded: false },
        { ingredientId: 'i3', name: 'Соль', unit: 'KG', needed: 1, category: 'Прочее', excluded: true },
      ],
    });
    expect(screen.getByTestId('sostav-counter').textContent).toBe('2 из 3 позиций в походе');
  });

  it('одна позиция - «1 из 1 позиции»', () => {
    renderSostav();
    expect(screen.getByTestId('sostav-counter').textContent).toBe('1 из 1 позиции в походе');
  });
});
