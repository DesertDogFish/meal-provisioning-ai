import { useEffect, useRef, useState } from 'react';

import { formatQty } from '../utils/format';

import UnitChip from './UnitChip';

/**
 * U31 (список багов 26.10): «одни дроби какие-то… не хочу вводить 0,015 кг».
 * Умное поле количества:
 *  - KG/L — ввод в граммах/миллилитрах с переключателем «г ↔ кг» («мл ↔ л»);
 *    режим по умолчанию: значение < 1 базовой единицы → граммы, иначе → кг;
 *    под полем — подсказка эквивалента («= 15 г» / «= 1,2 кг»);
 *  - PCS/PACK — обычный ввод в штуках/упаковках;
 *  - десятичный разделитель — запятая ИЛИ точка (parseAmount-семантика).
 *
 * Значение наружу отдаётся ВСЕГДА в базовых единицах (кг/л/шт/уп) — контракт
 * хранения не меняется (T0: KG/L хранят кг/л).
 */

export type AmountUnit = string;

export interface AmountInputProps {
  /** количество в базовых единицах (кг/л/шт/уп) */
  value: number | null;
  unit: AmountUnit;
  onChange: (baseValue: number) => void;
  disabled?: boolean;
  ariaLabel?: string;
  testId?: string;
  placeholder?: string;
  /** компактный размер (строки таблиц) */
  size?: 'sm' | 'md';
  /** Показывать единицу статично, без переключателя «г ↔ кг» (как .qty-unit в макете). */
  lockUnit?: boolean;
}

/** 'KG' | 'L' — весовые/объёмные единицы с граммовым режимом. */
export function isWeightUnit(unit: AmountUnit | null | undefined): boolean {
  return unit === 'KG' || unit === 'L';
}

export function parseDecimal(raw: string): number | null {
  const cleaned = String(raw).replace(',', '.').replace(/\s+/g, '');
  if (cleaned === '' || cleaned === '-') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Число → текст поля: без хвостовых нулей, запятая как разделитель. */
function toText(n: number): string {
  const rounded = Math.round(n * 1e6) / 1e6;
  return String(rounded).replace('.', ',');
}

type Mode = 'small' | 'base';

interface UnitLabels { small: string; base: string }

/** Подписи единиц: граммовая/миллилитровая для весовых и учётная. */
function labelsFor(unit: AmountUnit): UnitLabels {
  const small = unit === 'L' ? 'мл' : unit === 'KG' ? 'г' : '';
  const base = unit === 'L' ? 'л' : unit === 'KG' ? 'кг' : unit === 'PCS' ? 'шт' : unit === 'PACK' ? 'уп' : String(unit ?? '');
  return { small, base };
}

/** Значение в базовых единицах → текст поля в текущем режиме. */
function displayText(value: number | null, weight: boolean, mode: Mode): string {
  return value == null ? '' : toText(weight && mode === 'small' ? value * 1000 : value);
}

/** Введённое число режима → базовые единицы (кг/л/шт/уп). */
function toBase(n: number, weight: boolean, mode: Mode): number {
  return weight && mode === 'small' ? n / 1000 : n;
}

/** Подпись единицы в текущем режиме. */
function unitLabel(weight: boolean, mode: Mode, labels: UnitLabels): string {
  return weight ? (mode === 'small' ? labels.small : labels.base) : labels.base;
}

/** Варианты переключателя: статично при lockUnit, иначе г/кг (мл/л). */
function unitOptionsFor(weight: boolean, mode: Mode, labels: UnitLabels, lockUnit: boolean): string[] {
  if (lockUnit) return [unitLabel(weight, mode, labels)];
  return weight ? [labels.small, labels.base] : [labels.base];
}

/** Подсказка-эквивалент: «= 1,2 кг» в граммовом режиме, «= 15 г» в килограммовом. */
function hintFor(weight: boolean, baseValue: number | null, mode: Mode, unit: AmountUnit): string | null {
  if (!weight || baseValue == null || baseValue <= 0) return null;
  if (mode === 'small' && baseValue >= 1) return `= ${formatQty(baseValue, unit)}`;
  if (mode === 'base' && baseValue < 1) return `= ${formatQty(baseValue, unit)}`;
  return null;
}

export function AmountInput({
  value, unit, onChange, disabled, ariaLabel, testId, placeholder, size = 'md', lockUnit = false,
}: AmountInputProps) {
  const weight = isWeightUnit(unit);
  const labels = labelsFor(unit);

  const defaultMode: Mode = value != null && Math.abs(value) >= 1 ? 'base' : 'small';
  const [mode, setMode] = useState<Mode>(weight ? defaultMode : 'base');
  const [text, setText] = useState<string>(displayText(value, weight, mode));
  const focused = useRef(false);
  // переключатель «г↔кг» сам пересчитывает текст — подавляем один ресинк из props,
  // иначе эффект ниже затрёт введённое значение (в тестах/неконтролируемом родителе)
  const skipSync = useRef(false);

  // Синхронизация из props, пока поле не в фокусе (внешние сбросы/загрузка серверных данных)
  useEffect(() => {
    if (skipSync.current) { skipSync.current = false; return; }
    if (focused.current) return;
    setText(displayText(value, weight, mode));
  }, [value, mode, weight]);

  // Смена единицы (например, выбрали другой продукт в пикере — PCS → KG):
  // режим пересчитывается от текущего значения, иначе «500» осталось бы килограммами.
  // value читаем через ref — эффект должен срабатывать ТОЛЬКО на смену unit.
  const valueRef = useRef(value);
  valueRef.current = value;
  useEffect(() => {
    if (!isWeightUnit(unit)) { setMode('base'); return; }
    const v = valueRef.current;
    setMode(v != null && Math.abs(v) >= 1 ? 'base' : 'small');
  }, [unit]);

  const emit = (raw: string, m: Mode) => {
    const n = parseDecimal(raw);
    if (n == null || n < 0) return;
    // Не эмитим промежуточный 0 («0,5» печатается с ведущего нуля): иначе строка
    // состава в Модалке B на нуле мгновенно становится EXCLUDED и поле пропадает.
    // Исключение позиции — отдельная кнопка «Искл.», ноль количеством не вводится.
    if (n === 0) return;
    onChange(toBase(n, weight, m));
  };

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    // пересчитываем введённый текст в новый режим, чтобы значение не потерялось
    const n = parseDecimal(text);
    skipSync.current = true;
    setMode(next);
    if (n != null && n >= 0) {
      const base = toBase(n, weight, mode);
      setText(toText(next === 'small' ? base * 1000 : base));
      onChange(base);
    }
  };

  const parsed = parseDecimal(text);
  const baseValue = parsed == null ? null : toBase(parsed, weight, mode);
  const hint = hintFor(weight, baseValue, mode, unit);

  const pad = size === 'sm' ? 'px-2 py-1.5' : 'px-2 py-2';

  return (
    <span className="inline-flex items-center gap-1.5" data-testid={testId ? `${testId}-wrap` : undefined}>
      {/* Fix-4 (п.4): переключатель единиц подсвечивается ПОЛНОЙ высотой — контейнер
          items-stretch + overflow-hidden, активная кнопка тянется от верха до низа.
          Fix-4 (п.2): единый «квадратный» радиус всех полей ввода (--r-input). */}
      <span
        className="inline-flex items-stretch overflow-hidden"
        /* Fix-7 (п.13): внешний контур поля+блока единиц скруглён ЦЕЛИКОМ
           (слева у ввода и справа у выбора), внутренний стык — плоский.
           overflow-hidden обрезает квадратные углы детей по общему радиусу. */
        style={{ border: '1px solid var(--border)', background: 'var(--elev)', borderRadius: 'var(--r-input, 8px)' }}
      >
        <input
          type="text"
          inputMode="decimal"
          aria-label={ariaLabel}
          data-testid={testId}
          disabled={disabled}
          value={text}
          placeholder={placeholder ?? '0'}
          enterKeyHint="done"
          // Enter с экранной клавиатуры («Готово») закрывает клавиатуру:
          // значение уже ушло в onChange, blur нормализует текст.
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          onFocus={() => { focused.current = true; }}
          onBlur={() => {
            focused.current = false;
            // нормализуем текст из props (например, «15,500» → «15,5»; пусто при null)
            setText(displayText(value, weight, mode));
          }}
          onChange={(e) => {
            const raw = e.target.value;
            // разрешаем цифры, запятую/точку и пустую строку
            if (raw !== '' && !/^[\d\s]*[.,]?[\d\s]*$/.test(raw)) return;
            setText(raw);
            emit(raw, mode);
          }}
          className={`${pad} compact-input w-20 text-right text-sm outline-none bg-transparent`}
          style={{ color: 'var(--text)' }}
        />
        <UnitChip
          unit={unitLabel(weight, mode, labels)}
          options={unitOptionsFor(weight, mode, labels, lockUnit)}
          onChange={(u) => switchMode(u === labels.small ? 'small' : 'base')}
          disabled={disabled}
          testId={testId ? `${testId}-unit` : undefined}
          ariaLabel={`Единица количества «${ariaLabel ?? ''}»: ${unitLabel(weight, mode, labels)}`}
        />
      </span>
      {hint && (
        <span className="text-xs whitespace-nowrap" style={{ color: 'var(--muted)' }} data-testid={testId ? `${testId}-hint` : undefined}>
          {hint}
        </span>
      )}
    </span>
  );
}

export default AmountInput;
