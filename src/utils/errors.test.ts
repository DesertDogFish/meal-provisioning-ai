import { describe, it, expect } from 'vitest';

import { HttpStatus, type ValidationErrorDetail, type ConflictErrorDetail } from '../types/errors';

import {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  InternalError,
  InvalidOperationError,
} from './errors';

// Фабрики вместо магических литералов: контракт RFC 7807 с бэкендом
// (src/types/errors.ts) — одна точка правды на коды и заголовки.
const FIELD_ERRORS = [
  { field: 'email', message: 'Укажите адрес эл. почты', rejectedValue: 'bad' },
  { field: 'password', message: 'Пароль слишком короткий' },
];

const USED_IN = [
  { resourceType: 'recipe', resourceId: 'r-1', resourceName: 'Гречка с мясом' },
];

describe('errors (RFC 7807) — AppError как контракт с бэкендом', () => {
  it('AppError: message берётся из detail, имя класса AppError', () => {
    const e = new AppError({ type: 'about:blank', title: 'Boom', status: 500, detail: 'Детали' });
    expect(e.message).toBe('Детали');
    expect(e.name).toBe('AppError');
    expect(e).toBeInstanceOf(Error);
  });

  it('AppError: без detail message падает на title (не пустая строка)', () => {
    const e = new AppError({ type: 'about:blank', title: 'Boom', status: 500 });
    expect(e.message).toBe('Boom');
  });

  it('toProblemDetail: timestamp — ISO-строка момента входа, поля не теряются', () => {
    const e = new AppError({ type: 'about:blank', title: 'Boom', status: 500, detail: 'Д' });
    const pd = e.toProblemDetail();
    expect(pd.status).toBe(500);
    expect(pd.detail).toBe('Д');
    expect(pd.timestamp).toBe(e.timestamp.toISOString());
    expect(new Date(pd.timestamp as string).getTime()).not.toBeNaN();
  });
});

describe('errors — подклассы дают статус/заголовок бэкенда', () => {
  it('ValidationError: 400, errors пробрасываются и читаются геттером', () => {
    const e = new ValidationError(FIELD_ERRORS);
    expect(e).toBeInstanceOf(AppError);
    expect(e.problemDetail.status).toBe(HttpStatus.BAD_REQUEST);
    expect(e.problemDetail.title).toBe('Validation Error');
    expect((e.problemDetail as ValidationErrorDetail).errors).toHaveLength(2);
    expect(e.errors[0].field).toBe('email');
    expect(e.message).toBe('One or more fields failed validation');
  });

  it('ValidationError: кастомный detail заменяет дефолтный текст', () => {
    const e = new ValidationError([], 'Проверьте форму');
    expect(e.message).toBe('Проверьте форму');
  });

  it('UnauthorizedError/ForbiddenError: 401/403 и дефолтные тексты', () => {
    const unauth = new UnauthorizedError();
    const forbidden = new ForbiddenError();
    expect(unauth.problemDetail.status).toBe(HttpStatus.UNAUTHORIZED);
    expect(forbidden.problemDetail.status).toBe(HttpStatus.FORBIDDEN);
    expect(unauth.message).toBe('Authentication required');
    expect(forbidden.message).toBe('Access denied');
    expect(new UnauthorizedError('Сессия истекла').message).toBe('Сессия истекла');
  });

  it('NotFoundError: с id и без id — разные тексты (id в кавычках)', () => {
    expect(new NotFoundError('Поход', '42').message).toBe("Поход with id '42' not found");
    expect(new NotFoundError('Поход').message).toBe('Поход not found');
    expect(new NotFoundError('Поход').problemDetail.status).toBe(HttpStatus.NOT_FOUND);
  });

  it('ConflictError: 409, usedIn пробрасывается и читается геттером', () => {
    const e = new ConflictError('Нельзя удалить', USED_IN);
    expect(e.problemDetail.status).toBe(HttpStatus.CONFLICT);
    expect(e.usedIn).toEqual(USED_IN);
    expect((e.problemDetail as ConflictErrorDetail).usedIn).toEqual(USED_IN);
    expect(new ConflictError('Пусто').usedIn).toBeUndefined();
  });

  it('InternalError/InvalidOperationError: 500/400', () => {
    expect(new InternalError().problemDetail.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(new InternalError().message).toBe('An unexpected error occurred');
    const inv = new InvalidOperationError('Нельзя объединить поход с самим собой');
    expect(inv.problemDetail.status).toBe(HttpStatus.BAD_REQUEST);
    expect(inv.problemDetail.title).toBe('Invalid Operation');
  });

  it('каждый подкласс ставит своё имя (instanceof ломается после минификации)', () => {
    expect(new ValidationError([]).name).toBe('ValidationError');
    expect(new UnauthorizedError().name).toBe('UnauthorizedError');
    expect(new ForbiddenError().name).toBe('ForbiddenError');
    expect(new NotFoundError('x').name).toBe('NotFoundError');
    expect(new ConflictError('x').name).toBe('ConflictError');
    expect(new InternalError().name).toBe('InternalError');
    expect(new InvalidOperationError('x').name).toBe('InvalidOperationError');
  });
});
