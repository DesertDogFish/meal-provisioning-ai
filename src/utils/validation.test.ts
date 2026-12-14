import { describe, it, expect, vi } from 'vitest';

import {
  notNull,
  notBlank,
  email,
  size,
  positive,
  min,
  max,
  pattern,
  futureOrPresent,
  dateAfterOrEqual,
  oneOf,
  validate,
  validateReturnErrors,
  validateTrip,
  validateRegistration,
  validateIngredient,
  validateRecipe,
} from './validation';
import { ValidationError } from './errors';
import { PASSWORD_MIN_LENGTH } from './validationMessages';

// Фабрики вместо магических литералов: формы делят одни и те же правила.
const EMAIL_OK = 'review@provision.app';
const STRONG_PASSWORD = 'p'.repeat(PASSWORD_MIN_LENGTH);

// Дата в локальном календаре (YYYY-MM-DD) — та же единица, что шлют date-инпуты.
// toISOString() здесь нельзя: он даёт UTC-день, а валидаторы сравнивают с локальным.
const localDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const localDateShifted = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return localDate(d);
};
const futureDate = () => localDateShifted(3);
const pastDate = () => localDateShifted(-3);

describe('validation — отдельные правила: пустой вход не валит', () => {
  it('notNull: null/undefined — ошибка, 0 и пустая строка — валидны', () => {
    expect(notNull(null, 'name')).not.toBeNull();
    expect(notNull(undefined, 'name')).not.toBeNull();
    expect(notNull(0, 'name')).toBeNull();
    expect(notNull('', 'name')).toBeNull();
  });

  it('notBlank: пустая и пробельная строка — ошибка', () => {
    expect(notBlank('', 'name')).not.toBeNull();
    expect(notBlank('   ', 'name')).not.toBeNull();
    expect(notBlank(null, 'name')).not.toBeNull();
    expect(notBlank('Гречка', 'name')).toBeNull();
  });

  it('email: пустое — null (необязательное), кривое — ошибка (границы регулярки)', () => {
    expect(email('', 'email')).toBeNull();
    expect(email(null, 'email')).toBeNull();
    expect(email(EMAIL_OK, 'email')).toBeNull();
    expect(email('no-at.example.com', 'email')).toBe('Укажите корректный адрес эл. почты');
    expect(email('a@b', 'email')).toBe('Укажите корректный адрес эл. почты');
    expect(email('a b@c.d', 'email')).toBe('Укажите корректный адрес эл. почты');
  });

  it('size: границы min/max включительны', () => {
    expect(size('abc', 'field', 3, 5)).toBeNull();
    expect(size('abcde', 'field', 3, 5)).toBeNull();
    expect(size('ab', 'field', 3, 5)).not.toBeNull();
    expect(size('abcdef', 'field', 3, 5)).not.toBeNull();
    expect(size('', 'field', 3, 5)).toBeNull();
  });

  it('positive: 0 и отрицательные — ошибка, null/undefined — пропуск', () => {
    expect(positive(1, 'people')).toBeNull();
    expect(positive(0, 'people')).not.toBeNull();
    expect(positive(-5, 'people')).not.toBeNull();
    expect(positive(null, 'people')).toBeNull();
    expect(positive(undefined, 'people')).toBeNull();
  });

  it('min/max: границы включительны, null — пропуск', () => {
    expect(min(8, 'days', 8)).toBeNull();
    expect(min(7, 'days', 8)).not.toBeNull();
    expect(max(100, 'days', 100)).toBeNull();
    expect(max(101, 'days', 100)).not.toBeNull();
    expect(min(null, 'days', 8)).toBeNull();
    expect(max(undefined, 'days', 8)).toBeNull();
  });

  it('pattern: свой message важнее дефолтного, пустое — пропуск', () => {
    expect(pattern('AB-12', 'code', /^[A-Z]{2}-\d{2}$/)).toBeNull();
    expect(pattern('ab-12', 'code', /^[A-Z]{2}-\d{2}$/)).not.toBeNull();
    expect(pattern('ab', 'code', /^[A-Z]+$/, 'Только заглавные')).toBe('Только заглавные');
    expect(pattern('', 'code', /^[A-Z]+$/)).toBeNull();
  });

  it('futureOrPresent: сегодня (локальный день) — валидно, вчера — ошибка', () => {
    expect(futureOrPresent(localDate(new Date()), 'startDate')).toBeNull();
    expect(futureOrPresent(futureDate(), 'startDate')).toBeNull();
    expect(futureOrPresent(pastDate(), 'startDate')).not.toBeNull();
    expect(futureOrPresent('', 'startDate')).toBeNull();
  });

  it('futureOrPresent: граница дня не зависит от UTC-сдвига (00:30 МСК — по UTC ещё вчера)', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-13T21:30:00Z')); // 14.12.2026 00:30 МСК
      const today = localDate(new Date());
      expect(futureOrPresent(today, 'startDate')).toBeNull();
      expect(futureOrPresent(localDateShifted(-1), 'startDate')).not.toBeNull();
      // Отдельный кейс: UTC-дата в этот момент в восточных зонах вчерашняя,
      // поэтому «UTC-сегодня» может быть невалидным — это не баг.
      const utcDate = new Date().toISOString().slice(0, 10);
      if (utcDate !== today) {
        expect(futureOrPresent(utcDate, 'startDate')).not.toBeNull();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('dateAfterOrEqual: равные даты валидны, пустая любая сторона — пропуск', () => {
    expect(dateAfterOrEqual('2026-05-10', 'endDate', '2026-05-01', 'startDate')).toBeNull();
    expect(dateAfterOrEqual('2026-05-10', 'endDate', '2026-05-10', 'startDate')).toBeNull();
    expect(dateAfterOrEqual('2026-04-30', 'endDate', '2026-05-01', 'startDate')).not.toBeNull();
    expect(dateAfterOrEqual('', 'endDate', '2026-05-01', 'startDate')).toBeNull();
    expect(dateAfterOrEqual('2026-05-10', 'endDate', '', 'startDate')).toBeNull();
  });

  it('oneOf: null — пропуск, недопустимое значение — ошибка с перечнем', () => {
    expect(oneOf('KG', 'unit', ['KG', 'L', 'PCS'])).toBeNull();
    expect(oneOf(null, 'unit', ['KG', 'L', 'PCS'])).toBeNull();
    const msg = oneOf('GRAMS', 'unit', ['KG', 'L', 'PCS']);
    expect(msg).not.toBeNull();
    expect(msg).toContain('KG, L, PCS');
  });
});

describe('validate / validateReturnErrors — один провал на поле', () => {
  it('validate: все правила прошли — не бросает', () => {
    expect(() =>
      validate([{ field: 'name', value: 'Гречка', validators: [(v, f) => notBlank(v as string, f)] }]),
    ).not.toThrow();
  });

  it('validate: бросает ValidationError с FieldError и rejectedValue', () => {
    let caught: unknown;
    try {
      validate([{ field: 'name', value: '  ', validators: [(v, f) => notBlank(v as string, f)] }]);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ValidationError);
    const err = caught as ValidationError;
    expect(err.errors).toHaveLength(1);
    expect(err.errors[0].field).toBe('name');
    expect(err.errors[0].rejectedValue).toBe('  ');
  });

  it('validateReturnErrors: останавливается на первой ошибке поля (break, не continue)', () => {
    // Два валидатора падают на ОДНОМ поле: при continue здесь станет 2 ошибки.
    const errors = validateReturnErrors([
      {
        field: 'email',
        value: 'плохой',
        validators: [
          (v, _f) => (String(v).includes('@') ? null : 'Нет символа @'),
          () => 'Вторая ошибка того же поля',
        ],
      },
      { field: 'name', value: 'Ок', validators: [(v, _f) => (v ? null : 'Пусто')] },
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toBe('Нет символа @');
    expect(errors[0].field).toBe('email');
  });

  it('validate: тоже одна ошибка на поле при двух падающих валидаторах', () => {
    let caught: ValidationError | undefined;
    try {
      validate([
        {
          field: 'email',
          value: 'плохой',
          validators: [() => 'Первая', () => 'Вторая'],
        },
      ]);
    } catch (e) {
      caught = e as ValidationError;
    }
    expect(caught?.errors).toHaveLength(1);
  });

  it('пустой список правил — нет ошибок', () => {
    expect(validateReturnErrors([])).toEqual([]);
  });
});

describe('validateTrip — доменные правила похода', () => {
  it('корректный поход — без ошибок', () => {
    expect(
      validateTrip({ name: 'Кавказ', startDate: futureDate(), endDate: futureDate(), defaultPeople: 3 }),
    ).toEqual([]);
  });

  it('пустой объект: name + startDate + endDate + defaultPeople (граница null)', () => {
    const fields = validateTrip({}).map(e => e.field);
    expect(fields).toContain('name');
    expect(fields).toContain('startDate');
    expect(fields).toContain('endDate');
    expect(validateTrip({}).find(e => e.field === 'name')?.message).toContain('поход');
  });

  it('endDate раньше startDate — ошибка на endDate, дата прошлого не важна', () => {
    const errors = validateTrip({ name: 'Поход', startDate: '2026-05-10', endDate: '2026-05-01', defaultPeople: 2 });
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe('endDate');
    expect(errors[0].message).toContain('раньше');
  });

  it('defaultPeople = 0 — ошибка «больше нуля»', () => {
    const errors = validateTrip({ name: 'П', startDate: '2026-05-01', endDate: '2026-05-02', defaultPeople: 0 });
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe('defaultPeople');
    expect(errors[0].message).toContain('больше нуля');
  });

  it('нет startDate — только его ошибка; порядок дат не добавляет вторую на endDate', () => {
    const errors = validateTrip({ name: 'П', endDate: '2026-05-02', defaultPeople: 2 });
    expect(errors.map(e => e.field)).toEqual(['startDate']);
  });
});

describe('validateRegistration — синхронно с @Size(min=8) бэкенда', () => {
  const base = { email: EMAIL_OK, password: STRONG_PASSWORD, firstName: 'Иван', lastName: 'Петров' };

  it('корректная регистрация — без ошибок', () => {
    expect(validateRegistration(base)).toEqual([]);
  });

  it('короткий пароль — адресная копи, а не «от 8 до 100»', () => {
    const errors = validateRegistration({ ...base, password: 'p'.repeat(PASSWORD_MIN_LENGTH - 1) });
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe('password');
    expect(errors[0].message).not.toContain('от 8 до 100');
  });

  it('ровно PASSWORD_MIN_LENGTH символов — валидно (граница)', () => {
    expect(validateRegistration({ ...base, password: 'p'.repeat(PASSWORD_MIN_LENGTH) })).toEqual([]);
  });

  it('пустой пароль — notBlank (не падает на .length)', () => {
    const errors = validateRegistration({ ...base, password: '' });
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe('password');
  });

  it('плохой email и пустое имя — обе ошибки, по одной на поле', () => {
    const errors = validateRegistration({ ...base, email: 'плохой', firstName: '   ' });
    expect(errors.map(e => e.field).sort()).toEqual(['email', 'firstName']);
  });

  it('имя длиннее 50 — ошибка размера', () => {
    const errors = validateRegistration({ ...base, firstName: 'а'.repeat(51) });
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe('firstName');
  });
});

describe('validateIngredient / validateRecipe', () => {
  it('ingredient: валидный, пустая единица-ошибка, чужая единица-ошибка', () => {
    expect(validateIngredient({ name: 'Гречка', unit: 'KG', category: 'Крупы' })).toEqual([]);
    const badUnit = validateIngredient({ name: 'Гречка', unit: 'GRAMS', category: 'Крупы' });
    expect(badUnit).toHaveLength(1);
    expect(badUnit[0].field).toBe('unit');
    expect(validateIngredient({}).map(e => e.field).sort()).toEqual(['category', 'name']);
  });

  it('recipe: валидный рецепт', () => {
    expect(
      validateRecipe({ name: 'Гречка с мясом', mealType: 'LUNCH', baseServings: 4, ingredients: [{ id: 'i-1' }] }),
    ).toEqual([]);
  });

  it('recipe: пустой список ингредиентов — ошибка добавления', () => {
    const errors = validateRecipe({ name: 'Б', mealType: 'LUNCH', baseServings: 4, ingredients: [] });
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe('ingredients');
    expect(errors[0].message).toContain('ингредиент');
  });

  it('recipe: undefined ингредиенты — та же ошибка; чужая начинка времени', () => {
    expect(validateRecipe({ name: 'Б', mealType: 'SNACK', baseServings: 1 }).map(e => e.field)).toEqual(['ingredients']);
    expect(
      validateRecipe({ name: 'Б', mealType: 'BRUNCH', baseServings: 1, ingredients: [{}] }).map(e => e.field),
    ).toEqual(['mealType']);
  });

  it('recipe: baseServings = 0 — ошибка «больше нуля»', () => {
    const errors = validateRecipe({ name: 'Б', mealType: 'DINNER', baseServings: 0, ingredients: [{}] });
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe('baseServings');
  });
});
