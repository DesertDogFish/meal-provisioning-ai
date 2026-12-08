/**
 * План plans/done/2026-10-31-ux-audit-visual-inspection.md (подзадача 3, KB-32).
 *
 * Контракт поля даты в живом компоненте (R2: слой изменения — компонент):
 *  - значение показывается в ДД.ММ.ГГГГ, а не ISO;
 *  - набранная с клавиатуры дата коммитится в форму (полная — сразу,
 *    короткая — на blur/Enter), нераспознанный ввод откатывается;
 *  - заблокированное поле окончания объясняет причину подписью.
 */
/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

import { DatePicker } from './DatePicker';
import { DateRange } from './DateRange';

function input(id: string): HTMLInputElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`input #${id} не найден`);
  return el as HTMLInputElement;
}

describe('DatePicker — отображение значения (KB-32)', () => {
  it('значение формы в ДД.ММ.ГГГГ, а не ISO 2026-10-10', () => {
    render(<DatePicker value="2026-10-10" onChange={() => {}} id="d1" />);
    expect(input('d1').value).toBe('10.10.2026');
    expect(input('d1').value).not.toContain('2026-10-10');
  });

  it('пустое значение → виден плейсхолдер ДД.ММ.ГГГГ', () => {
    render(<DatePicker value={null} onChange={() => {}} id="d2" />);
    expect(input('d2').value).toBe('');
    expect(input('d2').placeholder).toBe('ДД.ММ.ГГГГ');
  });
});

describe('DatePicker — ленивый календарь и ввод (k812)', () => {
  it('ввод сразу после фокуса не теряется: узел не подменяется, пока поле в фокусе', () => {
    const onChange = vi.fn();
    render(<DatePicker value={null} onChange={onChange} id="dp-focus-race" />);
    const field = input('dp-focus-race');

    fireEvent.focus(field);
    // чанк datepicker стартует, но узел обязан остаться тем же
    expect(input('dp-focus-race')).toBe(field);

    fireEvent.change(field, { target: { value: '10.11.2026' } });
    expect(onChange).toHaveBeenLastCalledWith('2026-11-10');
    expect(input('dp-focus-race')).toBe(field);
    expect(field.value).toBe('10.11.2026');
  });
});

describe('DatePicker — коммит набранного с клавиатуры (KB-32)', () => {
  it('полная дата ДД.ММ.ГГГГ уходит в форму сразу (без blur)', () => {
    const onChange = vi.fn();
    render(<DatePicker value={null} onChange={onChange} id="d3" />);
    fireEvent.change(input('d3'), { target: { value: '10.11.2026' } });
    expect(onChange).toHaveBeenLastCalledWith('2026-11-10');
  });

  it('ISO-ввод (вставка из буфера / e2e fill) тоже коммитится', () => {
    const onChange = vi.fn();
    render(<DatePicker value={null} onChange={onChange} id="d4" />);
    fireEvent.change(input('d4'), { target: { value: '2026-07-01' } });
    expect(onChange).toHaveBeenLastCalledWith('2026-07-01');
  });

  it('короткая дата переживает blur и уходит в форму', () => {
    const onChange = vi.fn();
    render(<DatePicker value={null} onChange={onChange} id="d5" />);
    fireEvent.change(input('d5'), { target: { value: '1.7.26' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input('d5'));
    expect(onChange).toHaveBeenLastCalledWith('2026-07-01');
  });

  it('Enter коммитит набранное и не открывает выбор календарём', () => {
    const onChange = vi.fn();
    render(<DatePicker value={null} onChange={onChange} id="d6" />);
    fireEvent.change(input('d6'), { target: { value: '5.3.27' } });
    fireEvent.keyDown(input('d6'), { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith('2027-03-05');
  });

  it('нераспознанный ввод на blur откатывается к значению формы', () => {
    const onChange = vi.fn();
    render(<DatePicker value="2026-10-10" onChange={onChange} id="d7" />);
    fireEvent.change(input('d7'), { target: { value: '31.02.2026' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(input('d7'));
    expect(onChange).not.toHaveBeenCalled();
    expect(input('d7').value).toBe('10.10.2026');
  });

  it('очистка поля отдаёт пустую строку', () => {
    const onChange = vi.fn();
    render(<DatePicker value="2026-10-10" onChange={onChange} id="d8" />);
    fireEvent.change(input('d8'), { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith('');
  });
});

describe('DatePicker — брендовый попапер вместо нативного пикера (BL-47/п.3 bugs-app-ui)', () => {
  it('поле — input[type=text]: нативный браузерный пикер не используется', () => {
    render(<DatePicker value={null} onChange={() => {}} id="dp-native" />);
    expect(input('dp-native').type).toBe('text');
    expect(document.querySelector('input[type="date"]')).toBeNull();
  });

  it('один клик по полю открывает календарь, не подменяя input (k812)', async () => {
    render(<DatePicker value="2026-10-10" onChange={() => {}} id="dp-popper" />);
    expect(document.querySelector('.react-datepicker')).toBeNull();
    const field = input('dp-popper');
    fireEvent.click(field);
    // k812: попапер открывается по готовности чанка, без blur/второго клика.
    await waitFor(() => expect(document.querySelector('.react-datepicker')).not.toBeNull(), { timeout: 5000 });
    // Поле осталось тем же DOM-узлом: библиотека своего input не создаёт.
    expect(input('dp-popper')).toBe(field);
    const calendar = document.querySelector('.react-datepicker');
    // Брендовый стиль: calendarClassName="dark-calendar" (styles/DatePicker.css)
    expect(calendar!.classList.contains('dark-calendar')).toBe(true);
  });
});

/**
 * k274: календарь вылезал за модалку на телефоне. Поппер react-datepicker
 * позиционируется по полю (170px справа в строке цены) и на 390px уезжал за
 * правый край листа — «декабрь 2026» был обрезан. Решение: на ≤767px календарь
 * рендерится ИНЛАЙН (прямо в форме, под полем) — у него нет абсолютного
 * позиционирования, поэтому вылезти за лист он физически не может;
 * .dp-inline — блок в потоке на всю ширину контейнера. Десктоп не трогаем:
 * там остаётся поппер (placement 'bottom-end', react-datepicker сам его
 * разворачивает, если не влезает по краю).
 */
const MOBILE_QUERY = '(max-width: 767px)';

describe('DatePicker — календарь не выходит за модалку на телефоне (k274)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('на ≤767px календарь инлайн в форме (нет поппера и клика вне), на всю ширину', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === MOBILE_QUERY, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    render(<DatePicker value="2026-12-10" onChange={() => {}} id="dp-inline" />);
    // k763: на мобилке библиотека запрашивается сразу, но чанк грузится асинхронно.
    await waitFor(() => expect(document.querySelector('.dp-inline')).not.toBeNull(), { timeout: 5000 });
    const inline = document.querySelector('.dp-inline');
    expect(inline).not.toBeNull();
    // В инлайн-режиме ДЕРЖАТЕЛЬ и есть календарь: ему react-datepicker передаёт
    // calendarClassName («dark-calendar»), но НЕ базовый класс .react-datepicker
    // (его получает только контейнер поппера). Проверяем и Заголовок месяца —
    // ровно то, что обрезалось у владельца («декабрь 2026»).
    // Держатель несёт тему календаря (.dark-calendar) и сам заголовок месяца —
    // именно его обрезало у владельца. Базовый .react-datepicker в инлайне
    // не ставится вовсе (его вешает только контейнер поппера), поэтому стили
    // фона/рамки для инлайна описаны в DatePicker.css через .dp-inline.
    expect(inline!.classList.contains('dark-calendar')).toBe(true);
    expect(inline!.querySelector('.react-datepicker__current-month')?.textContent).toContain('декабрь 2026');
    // Поппера нет — значит, нечему позиционироваться мимо листа.
    expect(document.querySelector('.react-datepicker-popper')).toBeNull();
    // Поле ввода в этот момент на экране нет: инлайн-календарь его заменяет.
    // Сама дата уже в форме (значение пришло строкой ISO) — форма не страдает.
    expect(document.getElementById('dp-inline')).toBeNull();
  });

  it('на десктопе календарь по-прежнему поппер: до клика его нет, после — есть', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    render(<DatePicker value="2026-10-10" onChange={() => {}} id="dp-desktop" />);
    expect(document.querySelector('.react-datepicker')).toBeNull();
    const field = input('dp-desktop');
    fireEvent.click(field);
    await waitFor(() => expect(document.querySelector('.react-datepicker')).not.toBeNull(), { timeout: 5000 });
    expect(input('dp-desktop')).toBe(field);
  });
});

describe('DateRange — подсказка на заблокированном поле окончания (KB-32)', () => {
  it('endDate disabled + подпись «Сначала укажите дату начала» + aria-describedby', () => {
    render(<DateRange startDate="" endDate="" onStartDateChange={() => {}} onEndDateChange={() => {}} />);
    expect(input('end-date')).toBeDisabled();
    const hint = screen.getByTestId('end-date-hint');
    expect(hint.textContent).toBe('Сначала укажите дату начала');
    expect(hint.style.visibility).toBe('visible');
    expect(input('end-date').getAttribute('aria-describedby')).toBe('end-date-hint');
  });

  it('после даты начала подсказка скрыта, поле разблокировано', () => {
    render(<DateRange startDate="2026-10-10" endDate="2026-10-12" onStartDateChange={() => {}} onEndDateChange={() => {}} />);
    expect(input('end-date')).not.toBeDisabled();
    expect(screen.getByTestId('end-date-hint').style.visibility).toBe('hidden');
    expect(input('end-date').getAttribute('aria-describedby')).toBeNull();
    // min остаётся ISO — контракт CR-3 (e2e проверяет атрибут)
    expect(input('end-date').getAttribute('min')).toBe('2026-10-10');
  });

  it('оба поля показывают ДД.ММ.ГГГГ', () => {
    render(<DateRange startDate="2026-10-10" endDate="2026-10-12" onStartDateChange={() => {}} onEndDateChange={() => {}} />);
    expect(input('start-date').value).toBe('10.10.2026');
    expect(input('end-date').value).toBe('12.10.2026');
  });
});
