import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from 'vitest';

import type { ProblemDetail, ValidationErrorDetail, ConflictErrorDetail } from '../types/errors';

import {
  globalExceptionHandler,
  getValidationErrors,
  getConflictInfo,
  getErrorMessage,
  getErrorColor,
  AppError,
  ValidationError,
  NotFoundError,
} from './errorHandler';

// Фабрики: один ProblemDetail на нужный статус, а не литералы по всему файлу.
const problem = (status: number, extra: Partial<ProblemDetail> = {}): ProblemDetail => ({
  type: 'about:blank',
  title: `Status ${status}`,
  status,
  ...extra,
});

describe('globalExceptionHandler — маршрутизация', () => {
  let errorSpy: MockInstance<typeof console.error>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    globalExceptionHandler.reset();
    globalExceptionHandler.clearHistory();
  });

  afterEach(() => {
    errorSpy.mockRestore();
    globalExceptionHandler.reset();
    globalExceptionHandler.clearHistory();
  });

  it('ProblemDetail проходит без конверсии и зовёт хендлеры только своего статуса', () => {
    const pd = problem(409, { detail: 'Конфликт' });
    const on409 = vi.fn();
    const on400 = vi.fn();
    const onAny = vi.fn();
    globalExceptionHandler.onStatus(409, on409);
    globalExceptionHandler.onStatus(400, on400);
    globalExceptionHandler.onAny(onAny);

    const result = globalExceptionHandler.handle(pd);

    expect(result).toBe(pd);
    expect(on409).toHaveBeenCalledWith(pd);
    expect(on400).not.toHaveBeenCalled();
    expect(onAny).toHaveBeenCalledWith(pd);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('несколько хендлеров одного статуса вызываются все, в порядке регистрации', () => {
    const calls: string[] = [];
    globalExceptionHandler.onStatus(500, () => calls.push('first'));
    globalExceptionHandler.onStatus(500, () => calls.push('second'));
    globalExceptionHandler.handle(problem(500));
    expect(calls).toEqual(['first', 'second']);
  });

  it('AppError конвертируется через toProblemDetail (timestamp ISO)', () => {
    const err = new ValidationError([{ field: 'name', message: 'Заполните' }]);
    const on400 = vi.fn();
    globalExceptionHandler.onStatus(400, on400);

    const result = globalExceptionHandler.handle(err);

    expect(result.status).toBe(400);
    expect(typeof result.timestamp).toBe('string');
    expect((result as ValidationErrorDetail).errors[0].field).toBe('name');
    expect(on400).toHaveBeenCalledWith(result);
  });

  it('нативный Error → 500 Internal Server Error с message в detail', () => {
    const result = globalExceptionHandler.handle(new Error('сломалось'));
    expect(result.status).toBe(500);
    expect(result.title).toBe('Internal Server Error');
    expect(result.detail).toBe('сломалось');
  });

  it('неизвестное значение → 500 Unknown Error со String(value)', () => {
    const result = globalExceptionHandler.handle('строка вместо ошибки');
    expect(result.status).toBe(500);
    expect(result.title).toBe('Unknown Error');
    expect(result.detail).toBe('строка вместо ошибки');
  });

  it('null не роняет isProblemDetail', () => {
    expect(globalExceptionHandler.handle(null).title).toBe('Unknown Error');
  });

  it('история: новое сверху, копия наружу (наружу не мутируется)', () => {
    globalExceptionHandler.handle(problem(400));
    globalExceptionHandler.handle(problem(404));
    const history = globalExceptionHandler.getHistory();
    expect(history).toHaveLength(2);
    expect(history[0].status).toBe(404);
    history.pop();
    expect(globalExceptionHandler.getHistory()).toHaveLength(2);
  });

  it('история ограничена 50 записями (старые вытесняются)', () => {
    for (let i = 0; i < 55; i++) globalExceptionHandler.handle(problem(400, { detail: `e${i}` }));
    const history = globalExceptionHandler.getHistory();
    expect(history).toHaveLength(50);
    expect(history[0].detail).toBe('e54');
    expect(history[49].detail).toBe('e5');
  });

  it('clearHistory опустошает историю, reset снимает хендлеры', () => {
    const onAny = vi.fn();
    globalExceptionHandler.onAny(onAny);
    globalExceptionHandler.handle(problem(500));
    globalExceptionHandler.clearHistory();
    expect(globalExceptionHandler.getHistory()).toEqual([]);

    globalExceptionHandler.reset();
    globalExceptionHandler.handle(problem(500));
    expect(onAny).toHaveBeenCalledTimes(1);
  });
});

describe('helpers — извлечение ошибок и копи', () => {
  it('getValidationErrors: есть errors → пары field/message, иначе []', () => {
    const pd = problem(400, {
      errors: [{ field: 'email', message: 'Адрес', rejectedValue: 'x' }],
    }) as ValidationErrorDetail;
    expect(getValidationErrors(pd)).toEqual([{ field: 'email', message: 'Адрес' }]);
    expect(getValidationErrors(problem(400))).toEqual([]);
  });

  it('getConflictInfo: есть usedIn → список, иначе undefined', () => {
    const usedIn = [{ resourceType: 'recipe', resourceId: 'r-1', resourceName: 'Каша' }];
    const pd = problem(409, { usedIn }) as ConflictErrorDetail;
    expect(getConflictInfo(pd)).toEqual(usedIn);
    expect(getConflictInfo(problem(409))).toBeUndefined();
  });

  it('getErrorMessage: detail, где он есть; фиксированные копи для 401/403/500', () => {
    expect(getErrorMessage(problem(400, { detail: 'Своё' }))).toBe('Своё');
    expect(getErrorMessage(problem(400))).toBe('Некорректные данные');
    expect(getErrorMessage(problem(401, { detail: 'игнор' }))).toBe('Требуется авторизация');
    expect(getErrorMessage(problem(403))).toBe('Доступ запрещён');
    expect(getErrorMessage(problem(404))).toBe('Ресурс не найден');
    expect(getErrorMessage(problem(409, { detail: 'Занято' }))).toBe('Занято');
    expect(getErrorMessage(problem(500, { detail: 'стек' }))).toBe('Внутренняя ошибка сервера');
  });

  it('getErrorMessage: прочий статус → detail, затем title, затем общая копи', () => {
    expect(getErrorMessage(problem(418, { detail: 'Чайник' }))).toBe('Чайник');
    expect(getErrorMessage({ type: 'about:blank', title: 'Заголовок', status: 418 })).toBe('Заголовок');
    expect(getErrorMessage({ type: 'about:blank', title: '', status: 418 })).toBe('Произошла ошибка');
  });

  it('getErrorColor: цвет по статусу, неизвестный — slate', () => {
    expect(getErrorColor(400)).toBe('amber');
    expect(getErrorColor(401)).toBe('orange');
    expect(getErrorColor(403)).toBe('red');
    expect(getErrorColor(404)).toBe('blue');
    expect(getErrorColor(409)).toBe('purple');
    expect(getErrorColor(500)).toBe('red');
    expect(getErrorColor(418)).toBe('slate');
  });

  it('re-export классов совпадает с errors.ts (один класс, не копия)', () => {
    const e = new NotFoundError('Поход', '7');
    expect(e).toBeInstanceOf(AppError);
    expect(globalExceptionHandler.handle(e).status).toBe(404);
  });
});
