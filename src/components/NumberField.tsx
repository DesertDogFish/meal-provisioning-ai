import { useEffect, useState } from 'react';

/**
 * Адаптивный шаг: порядок данных − 1
 * Сотни → 10, тысячи → 100, десятки → 1, 0.5 → 0.01, 0.005 → 0.0001
 */
export function adaptiveStep(ref: number | null | undefined): number {
  const r = Math.max(ref ?? 10, 0.0001);
  const e = Math.floor(Math.log10(r));
  return +Math.pow(10, e - 1).toFixed(4);
}

const round = (v: number, d: number) => +v.toFixed(d);

const textOf = (v: number | null) => (v == null ? '' : String(v));

const wrapClass = (size: 'md' | 'sm', disabled: boolean) => `nf nf-${size}${disabled ? ' nf-disabled' : ''}`;

const stepBase = (stepRef: number | null | undefined, value: number | null) => stepRef ?? value ?? 10;

const bumpBase = (value: number | null, stepRef: number | null | undefined) => value ?? stepRef ?? 0;

/** Кнопка −/+: подпись, доступное имя и заголовок зависят только от направления. */
function Stepper({ dir, step, disabled, onClick }: { dir: 1 | -1; step: number; disabled: boolean; onClick: () => void }) {
  const up = dir === 1;
  return (
    <button
      type="button"
      className="nf-btn"
      aria-label={up ? 'Увеличить' : 'Уменьшить'}
      title={`${up ? '+' : '−'}${step}`}
      disabled={disabled}
      onClick={onClick}
    >
      {up ? '+' : '−'}
    </button>
  );
}

interface NumberFieldProps {
  value: number | null;
  onCommit: (v: number | null) => void;
  /** Порядок данных для шага: план ?? текущее ?? 10 */
  stepRef?: number | null;
  placeholder?: string;
  min?: number;
  maxDecimals?: number;   // округление при коммите
  minStep?: number;       // кламп шага (админка: 0.001 под NUMERIC(14,3))
  size?: 'md' | 'sm';
  testId?: string;
  ariaLabel?: string;
  /** Fix-3 (п.2): блокировка ввода (например, чек — до подтверждения закупки) */
  disabled?: boolean;
  /** Владелец 07.11.2026: без кнопок −/+ (ввод суммы чека прямо в строке) */
  noSteppers?: boolean;
  /** автофокус: «нажал + стоимость → сразу печатаю» */
  autoFocus?: boolean;
  /**
   * Владелец 07.11.2026: на Android у `type=number` клавиатура отдаёт действие
   * «Next» — фокус уезжал на следующее поле вместо закрытия клавиатуры.
   * `text` + inputmode=decimal даёт честную кнопку «Готово».
   */
  inputType?: 'number' | 'text';
}

export function NumberField({
  value, onCommit, stepRef, placeholder = '= план', min = 0,
  maxDecimals = 2, minStep = 0, size = 'md', testId, ariaLabel, disabled = false,
  noSteppers = false, autoFocus = false, inputType = 'number',
}: NumberFieldProps) {
  const [draft, setDraft] = useState<string>(textOf(value));
  useEffect(() => setDraft(textOf(value)), [value]);

  const ref = stepBase(stepRef, value);
  const step = Math.max(adaptiveStep(ref), minStep);
  const decimals = maxDecimals;

  const commit = (raw: string) => {
    if (raw.trim() === '') return onCommit(null);
    const n = parseFloat(raw.replace(',', '.'));
    if (Number.isNaN(n)) return setDraft(value == null ? '' : String(value));
    onCommit(round(Math.max(min, n), decimals));
  };

  const bump = (dir: 1 | -1) => {
    const base = bumpBase(value, stepRef);
    onCommit(round(Math.max(min, base + dir * step), decimals));
  };

  return (
    <span className={wrapClass(size, disabled)} data-testid={testId ? `${testId}-wrap` : undefined}>
      {!noSteppers && <Stepper dir={-1} step={step} disabled={disabled} onClick={() => bump(-1)} />}
      <input
        className="nf-input" 
        type={inputType}
        inputMode="decimal" 
        step={step}
        data-testid={testId} 
        aria-label={ariaLabel} 
        placeholder={placeholder}
        disabled={disabled}
        value={draft}
        autoFocus={autoFocus}
        onChange={e => setDraft(e.target.value)}
        onBlur={e => commit(e.target.value)}
        enterKeyHint="done"
        onKeyDown={e => {
          // Владелец 07.11.2026: по «Готово» на экранной клавиатуре значение подтверждалось,
          // но фокус оставался в поле — клавиатура не убиралась. Блюрим явно.
          if (e.key === 'Enter') {
            commit(e.currentTarget.value);
            e.currentTarget.blur();
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            bump(1);
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            bump(-1);
          }
        }}
      />
      {!noSteppers && <Stepper dir={1} step={step} disabled={disabled} onClick={() => bump(1)} />}
    </span>
  );
}
