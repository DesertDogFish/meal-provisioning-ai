/**
 * Библиотечный календарь (react-datepicker + date-fns). Грузится лениво из
 * `DatePicker.tsx` при первом открытии поля (или сразу на мобилке, где
 * календарь инлайн). До загрузки поле работает как `NativeInput`.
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

export default function DatePickerLibrary({
  value, onChange, placeholder, minDate, maxDate, disabled, error, id, describedBy,
  initialOpen = false,
}: DatePickerProps & { initialOpen?: boolean }) {
  // Значение формы храним как ISO YYYY-MM-DD; текстовое поле принимает его как есть.
  const selected = value ? new Date(`${value}T00:00:00`) : null;
  /** ФАЗА 13: попапером управляем сами (клик по полю/иконке открывает). */
  const [pickerOpen, setPickerOpen] = React.useState(initialOpen);
  /** k274: на телефоне (≤767px) календарь рендерим инлайн. */
  const isMobile = useIsMobile();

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
    // '' выше. Раньше здесь форма молча обнулялась при опечатке в дате.
    if (!iso) return;
    // ВАЖНО: здесь НЕ фильтруем по minDate/maxDate. Ограничения выборки в
    // календаре обеспечивает сам react-datepicker (minDate/maxDate), а ручному
    // вводу текстового поля они не указ (контракт CR-3 в тестах TripForm:
    // endDate раньше startDate должен доходить до валидатора формы и давать
    // «endDate must be on or after startDate», а не молча отбрасываться).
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

  return (
    <ReactDatePicker
      selected={selected}
      onChange={handleChange}
      onInputClick={() => { if (!disabled) setPickerOpen(true); }}
      // Инлайн-календарь всегда виден: управлять признаком «открыт» не нужно.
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
      // k274: на десктопе якорь к правому краю поля — в строке цены календарь
      // растёт влево от даты и не вылезает за лист модалки.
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
