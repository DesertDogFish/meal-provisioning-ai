/**
 * Нативное текстовое поле даты — fallback до загрузки react-datepicker и
 * `customInput` для библиотечного календаря. Без зависимости от библиотеки.
 */
import React, { forwardRef } from 'react';

import { isCompleteDateText, parseDateInput } from '../../utils/dateInput';

import { isISODate, normalizeForDateInput } from './dateMath';

export interface NativeInputProps {
  /** ISO YYYY-MM-DD — пробрасывается через inputProps (cloneElement их не отдаёт) */
  min?: string;
  max?: string;
  /** классы состояния (error/disabled) — тоже теряются в cloneElement */
  stateClassName?: string;
  /** значение из react-datepicker: formatted selected или напечатанный inputValue */
  value?: string | null;
  /** обработчик react-datepicker (парсит введённое по dateFormat) */
  onChange?: (...args: unknown[]) => void;
  /** НАШ колбэк: (ISO строка) → DateRange/DatePicker.onChange. Приоритетнее onChange. */
  onDateChange?: (value: string) => void;
  /** ФАЗА 13: очистка поля (крестик внутри input[type=text]) */
  onClear?: () => void;
  onClick?: React.MouseEventHandler<HTMLInputElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  className?: string;
  id?: string;
  name?: string;
  title?: string;
  tabIndex?: number | string;
  autoComplete?: string;
  autoFocus?: boolean;
  form?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-required'?: boolean | 'true' | 'false';
}

const NativeInput = forwardRef<HTMLInputElement, NativeInputProps>(function NativeInput(props, ref) {
  // Берём только те пропсы, которые реально нужны инпуту: cloneElement отдаёт нам
  // всё внутреннее состояние react-datepicker, лишнее растеклось бы DOM-атрибутами.
  const {
    value, min, max, disabled, readOnly, required, placeholder,
    className, stateClassName, id, name, title, tabIndex, autoFocus, form,
    onFocus, onBlur, onClick, onKeyDown,
  } = props;
  // Собственный controlled-стейт: react-datepicker в тестовых средах (jsdom/
  // happy-dom) не пробрасывает synthetic change-события в свой onChange, поэтому
  // мы храним «напечатанное» значение сами и при необходимости синхронизируемся
  // с prop value (внешний controlled-источник — выбор из календаря, автоподтягивание).
  const [typed, setTyped] = React.useState<string | null>(null);
  const lastPropValue = React.useRef(value ?? '');
  if ((value ?? '') !== lastPropValue.current) {
    lastPropValue.current = value ?? '';
    setTyped(null); // prop изменился извне → сбрасываем локальный ввод
  }
  const display = typed != null ? typed : normalizeForDateInput(value);

  /** Отправить значение наверх: наш колбэк onDateChange приоритетнее onChange. */
  const commit = (iso: string) => {
    if (props.onDateChange) props.onDateChange(iso);
    else props.onChange?.(iso);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // '' при очистке; ПОЛНОСТЬЮ набранная дата (ДД.ММ.ГГГГ или ISO из буфера)
    // коммитится сразу — Playwright `fill` и быстрый ввод не делают blur,
    // а «залипание» ненабранного значения было симптомом KB-32.
    if (raw === '') {
      setTyped('');
      commit('');
      return;
    }
    setTyped(raw);
    // Коммитим ТОЛЬКО реально существующую дату: «31.02.2026» сформирована
    // верно, но не существует — молча стирать значение формы нельзя (KB-32:
    // «поле выглядит заполненным, а форма пустая» — ровно тот же симптом).
    if (isCompleteDateText(raw)) {
      const iso = parseDateInput(raw);
      if (iso) commit(iso);
    }
  };

  /**
   * KB-32 (п.3): коммит набранного на blur/Enter.
   * Полный текст уже ушёл наверх в handleChange; здесь доезжают короткие
   * варианты («1.7.26», «10.11.26») и откатывается нераспознанный ввод —
   * поле не остаётся в состоянии «выглядит заполненным, но форма пустая».
   */
  const commitTyped = (): boolean => {
    if (typed == null) return false;
    const iso = parseDateInput(typed);
    if (iso) {
      commit(iso);
      return true;
    }
    setTyped(null); // нераспознанное — откат к значению из формы
    return false;
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    commitTyped();
    onBlur?.(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Enter по НАБРАННОМУ тексту — наш коммит; иначе (календарь открыт,
    // пользователь ходит стрелками) передаём событие react-datepicker.
    if (e.key === 'Enter' && typed != null && typed.trim() !== '' && parseDateInput(typed)) {
      e.preventDefault();
      commitTyped();
      return;
    }
    onKeyDown?.(e);
  };

  return (
    <span className="dp-field-wrap">
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={display}
        min={min}
        {...(isISODate(max) ? { max } : {})}
        disabled={disabled}
        readOnly={readOnly}
        required={required}
        placeholder={placeholder}
        className={['dp-text-input', className, stateClassName].filter(Boolean).join(' ') || undefined}
        id={id}
        name={name}
        title={title}
        tabIndex={tabIndex as number | undefined}
        autoFocus={autoFocus}
        form={form}
        aria-label={props['aria-label']}
        aria-describedby={props['aria-describedby']}
        aria-invalid={props['aria-invalid']}
        aria-required={props['aria-required']}
        onFocus={onFocus}
        onBlur={handleBlur}
        onClick={onClick}
        onKeyDown={handleKeyDown}
        onChange={handleChange}
      />
      {/* CR-4: иконка календаря — наша (lucide), а не браузерная. Клик по ней
          всплывает в input → открывает попапер react-datepicker. pointer-events:
          none, чтобы каретка поля не менялась. */}
      <svg
        className="dp-icon"
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
      {/* ФАЗА 13: очистка поля (у text-input нет браузерного «явного» крестика) */}
      {!disabled && !readOnly && display !== '' && props.onClear && (
        <button
          type="button"
          className="dp-clear"
          tabIndex={-1}
          aria-label="Очистить дату"
          onMouseDown={(e) => e.preventDefault()} // не даём инпуту потерять фокус раньше клика
          onClick={(e) => { e.stopPropagation(); props.onClear?.(); }}
        >
          ×
        </button>
      )}
    </span>
  );
});

export default NativeInput;
