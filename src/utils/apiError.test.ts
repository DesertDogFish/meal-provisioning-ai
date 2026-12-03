import { describe, it, expect } from 'vitest';

import { errorDetail, errorStatus, toApiError } from './apiError';

/**
 * Задача «убрать any»: разбор ошибок без `any`.
 *
 * Главное, что проверяется — что функция не падает на неожиданном значении и
 * не выдумывает текст. Раньше здесь был `err?.detail` на `any`: при любом
 * изменении контракта UI молча показывал бы общее «Не удалось», и причину
 * пришлось бы искать в консоли.
 */
describe('toApiError — сужение неизвестной ошибки', () => {
  it('читает ProblemDetail от бэкенда', () => {
    const e = toApiError({ status: 409, title: 'Conflict', detail: 'Продукт уже есть' });
    expect(e.status).toBe(409);
    expect(e.title).toBe('Conflict');
    expect(e.detail).toBe('Продукт уже есть');
  });

  it('разворачивает вложенную {error: {...}}', () => {
    // Клиент иногда оборачивает ProblemDetail — без разворота будет [object Object]
    const e = toApiError({ error: { status: 500, detail: 'Внутренняя' } });
    expect(e.status).toBe(500);
    expect(e.detail).toBe('Внутренняя');
  });

  it('строка как ошибка', () => {
    expect(toApiError('что-то пошло не так').message).toBe('что-то пошло не так');
  });

  it('null / undefined / число не падают', () => {
    expect(toApiError(null)).toEqual({});
    expect(toApiError(undefined)).toEqual({});
    expect(toApiError(42)).toEqual({});
  });

  it('пустые строки игнорируются (иначе тост будет пустым)', () => {
    const e = toApiError({ detail: '   ', message: 'Реальное сообщение' });
    expect(e.detail).toBeUndefined();
    expect(e.message).toBe('Реальное сообщение');
  });
});

describe('errorDetail — порядок полей', () => {
  it('detail важнее message и title', () => {
    expect(errorDetail({ detail: 'точно', message: 'общее', title: 'Заголовок' })).toBe('точно');
  });

  it('message важнее title', () => {
    expect(errorDetail({ message: 'точнее', title: 'Заголовок' })).toBe('точнее');
  });

  it('title последний шанс', () => {
    expect(errorDetail({ title: 'Validation Error' })).toBe('Validation Error');
  });

  it('пустая ошибка → null, а не пустая строка', () => {
    expect(errorDetail({})).toBeNull();
    expect(errorDetail(null)).toBeNull();
  });
});

describe('errorStatus', () => {
  it('достаёт код', () => {
    expect(errorStatus({ status: 404 })).toBe(404);
  });

  it('нет кода → null', () => {
    expect(errorStatus({ detail: 'x' })).toBeNull();
    expect(errorStatus('строка')).toBeNull();
  });
});
