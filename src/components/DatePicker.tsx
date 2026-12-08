import React, { Suspense, useState } from 'react';

import { DATE_INPUT_PATTERN } from '../utils/dateInput';

import { useIsMobile } from './FilterSheet';
import NativeInput, { type NativeInputProps } from './datepicker/NativeInput';
import { toISO } from './datepicker/dateMath';
import type { DatePickerProps } from './datepicker/types';
import './DatePicker.css';

export type { DatePickerProps } from './datepicker/types';

/**
 * k763: react-datepicker + date-fns грузим лениво отдельным чанком. Пока чанк
 * не загружен, поле — тот же `NativeInput` (нативный text-input с иконкой и
 * очисткой), поэтому дату можно набрать сразу. Библиотека запрашивается при
 * первом фокусе/клике (на мобилке — сразу: там календарь инлайн и всегда виден).
 */
const DatePickerLibrary = React.lazy(() => import('./datepicker/DatePickerLibrary'));

export function DatePicker(props: DatePickerProps) {
  const { value, onChange, placeholder, minDate, maxDate, disabled, error, id, describedBy } = props;
  const isMobile = useIsMobile();
  const [libraryRequested, setLibraryRequested] = useState(false);
  const requested = libraryRequested || isMobile;

  const requestLibrary = () => {
    if (!disabled) setLibraryRequested(true);
  };

  // Контракт fallback-поля тот же, что у customInput библиотеки: ISO → форма.
  const inputProps: NativeInputProps = {
    value: value ?? '',
    min: toISO(minDate),
    max: toISO(maxDate),
    disabled,
    placeholder: placeholder ?? DATE_INPUT_PATTERN,
    id,
    stateClassName: `${error ? 'error' : ''} ${disabled ? 'disabled' : ''}`.trim() || undefined,
    onDateChange: (next) => onChange(next),
    'aria-describedby': describedBy,
  };

  if (!requested) {
    return <NativeInput {...inputProps} onClick={requestLibrary} onFocus={requestLibrary} />;
  }

  return (
    <Suspense fallback={<NativeInput {...inputProps} onClick={requestLibrary} onFocus={requestLibrary} />}>
      <DatePickerLibrary {...props} initialOpen />
    </Suspense>
  );
}
