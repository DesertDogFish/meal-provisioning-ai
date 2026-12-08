import React, { Suspense, useEffect, useState } from 'react';

import { DATE_INPUT_PATTERN } from '../utils/dateInput';

import { useIsMobile } from './FilterSheet';
import NativeInput, { type NativeInputProps } from './datepicker/NativeInput';
import { toISO } from './datepicker/dateMath';
import type { DatePickerProps } from './datepicker/types';
import './DatePicker.css';

export type { DatePickerProps } from './datepicker/types';

/** k763: библиотека календаря — отдельный чанк, грузится лениво. */
const DatePickerLibrary = React.lazy(() => import('./datepicker/DatePickerLibrary'));

/**
 * k763 + k812: react-datepicker грузится лениво. На десктопе `NativeInput`
 * смонтирован ВСЕГДА и остаётся единственным input: клик по нему открывает
 * попапер, библиотека подключается отдельным чанком и рисует календарь от
 * невидимого якоря (`mode="anchor"`), не создавая второй input. Поэтому
 * фокус, каретка и набранное значение не теряются, а календарь открывается
 * с первого клика (пока чанк грузится — мини-индикатор в поповере).
 * На мобилке календарь инлайн, поэтому там библиотека заменяет поле.
 */
export function DatePicker(props: DatePickerProps) {
  const { value, onChange, placeholder, minDate, maxDate, disabled, error, id, describedBy } = props;
  const isMobile = useIsMobile();
  const [requested, setRequested] = useState(isMobile);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (isMobile) setRequested(true);
  }, [isMobile]);

  const ensureLibrary = () => setRequested(true);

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

  if (isMobile) {
    return (
      <Suspense fallback={<NativeInput {...inputProps} />}>
        <DatePickerLibrary {...props} />
      </Suspense>
    );
  }

  return (
    <span className="dp-root">
      <NativeInput
        {...inputProps}
        onFocus={ensureLibrary}
        onClick={() => { ensureLibrary(); if (!disabled) setOpen(true); }}
      />
      {requested && (
        <Suspense
          fallback={open ? (
            <span className="dp-popover-loading" role="status">Загрузка календаря…</span>
          ) : null}
        >
          <DatePickerLibrary
            {...props}
            mode="anchor"
            open={open}
            onOpenChange={setOpen}
          />
        </Suspense>
      )}
    </span>
  );
}
