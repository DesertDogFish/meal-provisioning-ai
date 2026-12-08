/**
 * Библиотечный календарь (react-datepicker + date-fns). Грузится лениво из
 * `DatePicker.tsx` при первом клике/фокусе (или сразу на мобилке, где
 * календарь инлайн).
 *
 * k812: на десктопе библиотека НЕ создаёт второй input — поле (`NativeInput`)
 * живёт в `DatePicker.tsx` постоянно, а календарь рендерится попапером от
 * невидимого якоря (`mode="anchor"`). Поэтому узел ввода не подменяется:
 * фокус, каретка и набранное значение не теряются даже пока чанк грузится.
 */
import React from 'react';
import ReactDatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { ru } from 'date-fns/locale';

import { parseDateInput, DATE_INPUT_PATTERN } from '../../utils/dateInput';
import { useIsMobile } from '../FilterSheet';

import NativeInput, { type NativeInputProps } from './NativeInput';
import { dateToISO, toISO } from './dateMath';
import type { DatePickerProps } from './types';

/** Парсер значения из onChange react-datepicker. */
const parseDate = (text: string): Date | null => {
  const iso = parseDateInput(text);
  return iso ? new Date(`${iso}T00:00:00`) : null;
};

/** Пропсы ReactDatePicker, не вошедшие в public .d.ts пакета (но рабочие в рантайме). */
const undocumentedPickerProps = { parseDate } as unknown as Record<string, never>;

/** Невидимый якорь попапера: real input остаётся в DatePicker.tsx. */
const AnchorInput = React.forwardRef<HTMLSpanElement>(function AnchorInput(_props, ref) {
  return <span ref={ref} className="dp-anchor" aria-hidden="true" />;
});

interface LibraryProps extends DatePickerProps {
  /** anchor — календарь-попапер без своего input (desktop, k812). */
  mode?: 'anchor' | 'field';
  /** Управляемое открытие попапера (anchor-режим). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export default function DatePickerLibrary({
  value, onChange, placeholder, minDate, maxDate, disabled, error, id, describedBy,
  mode = 'field', open: controlledOpen, onOpenChange,
}: LibraryProps) {
  const selected = value ? new Date(`${value}T00:00:00`) : null;
  /** k274: на телефоне (≤767px) календарь рендерим инлайн. */
  const isMobile = useIsMobile();
  const [fieldOpen, setFieldOpen] = React.useState(false);
  const pickerOpen = mode === 'anchor' ? Boolean(controlledOpen) : fieldOpen;
  const setPickerOpen = (next: boolean) => {
    if (mode === 'anchor') onOpenChange?.(next);
    else setFieldOpen(next);
  };

  const handleChange = (date: Date | string | number | null) => {
    // '' — явная очистка поля (текстовое поле отдаёт пустую строку).
    if (typeof date === 'string' && date === '') {
      setPickerOpen(false);
      onChange('');
      return;
    }
    const iso = dateToISO(date);
    // null/undefined от react-datepicker (нераспознанный текст в его внутреннем
    // handleChange) НЕ означает «очистили поле»: явная очистка приходит строкой
    // '' выше.
    if (!iso) return;
    setPickerOpen(false); // день выбран — закрываем попапер
    onChange(iso);
  };

  const inputProps: NativeInputProps = {
    value: value ?? '',
    min: toISO(minDate),
    max: toISO(maxDate),
    disabled,
    placeholder: placeholder ?? DATE_INPUT_PATTERN,
    stateClassName: `${error ? 'error' : ''} ${disabled ? 'disabled' : ''}`.trim() || undefined,
    onDateChange: handleChange,
    'aria-describedby': describedBy,
  };

  const inlineHolder = isMobile
    ? ({ children, className }: { children?: React.ReactNode; className?: string }) => (
      <div className={`dp-inline dark-calendar${className ? ` ${className}` : ''}`} data-testid="dp-inline-calendar">
        {children}
      </div>
    )
    : undefined;

  if (mode === 'anchor') {
    return (
      <ReactDatePicker
        selected={selected}
        onChange={handleChange}
        open={pickerOpen}
        onClickOutside={() => setPickerOpen(false)}
        {...undocumentedPickerProps}
        dateFormat="dd.MM.yyyy"
        locale={ru}
        minDate={minDate}
        maxDate={maxDate}
        disabled={disabled}
        showPopperArrow={false}
        // k274: на десктопе якорь к правому краю поля — календарь растёт влево.
        popperPlacement="bottom-end"
        popperContainer={undefined}
        calendarClassName="dark-calendar"
        wrapperClassName="dp-anchor-wrap"
        customInput={<AnchorInput />}
      />
    );
  }

  return (
    <ReactDatePicker
      selected={selected}
      onChange={handleChange}
      onInputClick={() => { if (!disabled) setPickerOpen(true); }}
      {...(isMobile ? { inline: true } : { open: pickerOpen })}
      onFocus={() => setPickerOpen(true)}
      onClickOutside={() => setPickerOpen(false)}
      {...undocumentedPickerProps}
      dateFormat="dd.MM.yyyy"
      locale={ru}
      placeholderText={placeholder ?? DATE_INPUT_PATTERN}
      minDate={minDate}
      maxDate={maxDate}
      disabled={disabled}
      showPopperArrow={false}
      popperPlacement={isMobile ? undefined : 'bottom-end'}
      popperContainer={undefined}
      id={id}
      aria-label={placeholder ?? DATE_INPUT_PATTERN}
      calendarClassName="dark-calendar"
      className="date-picker-input dp-text-input"
      wrapperClassName="w-full date-picker-wrapper"
      customInput={<NativeInput {...inputProps} />}
      {...(inlineHolder ? { calendarContainer: inlineHolder } : {})}
    />
  );
}
