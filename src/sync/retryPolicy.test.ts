/**
 * Политика повторов (`offline-replay-impl`, шаг 9): каждая ошибка получает
 * РОВНО один класс — карантин, ожидание входа или обычный повтор.
 *
 * Почему таблицей: «застряло» и «сеть моргнула» различаются не текстом ошибки,
 * а решением. Одна таблица на все статусы не даёт им снова смешаться.
 */
import { describe, expect, it } from 'vitest';

import {
  QUARANTINE_STATUSES,
  classifyFailure,
  failureText,
  isQuarantined,
  looksLikeAuth,
} from './retryPolicy';

const NETWORK = null;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const BAD_REQUEST = 400;
const UNPROCESSABLE = 422;
const CONFLICT = 409;
const NOT_FOUND = 404;
const SERVER_ERROR = 500;
const SERVICE_UNAVAILABLE = 503;

const PLAIN_DENIED = 'Access Denied';
const EXPIRED_TOKEN = 'JWT expired';

describe('retryPolicy — классификация ошибки', () => {
  it('401 ждёт вход: needsAuth, без карантина', () => {
    expect(classifyFailure({ status: UNAUTHORIZED })).toEqual({
      kind: 'auth', needsAuth: true, quarantine: false,
    });
  });

  it('403 без намёка на вход — карантин: повтор не поможет, пока не изменится роль', () => {
    expect(classifyFailure({ status: FORBIDDEN, detail: PLAIN_DENIED })).toEqual({
      kind: 'quarantine', needsAuth: false, quarantine: true,
    });
  });

  it('403 с намёком на истёкшую сессию/токен ждёт вход, а не карантин', () => {
    expect(classifyFailure({ status: FORBIDDEN, detail: EXPIRED_TOKEN })).toEqual({
      kind: 'auth', needsAuth: true, quarantine: false,
    });
  });

  it.each([
    [BAD_REQUEST, 'invalid body'],
    [UNPROCESSABLE, 'unprocessable entity'],
  ])('%i → карантин: правку нужно поправить, повтор бессмыслен', (status, detail) => {
    expect(classifyFailure({ status, detail })).toEqual({
      kind: 'quarantine', needsAuth: false, quarantine: true,
    });
  });

  it('409 из-за версии → перечитать и слить заново', () => {
    expect(classifyFailure({ status: CONFLICT, versionConflict: true })).toEqual({
      kind: 'version', needsAuth: false, quarantine: false,
    });
  });

  it('409 без конфликта версии → снять с очереди (решает вызывающий)', () => {
    expect(classifyFailure({ status: CONFLICT, detail: 'EXCLUDED_FROM_SHOPPING' })).toEqual({
      kind: 'conflict', needsAuth: false, quarantine: false,
    });
  });

  it('404 → объекта нет (политика снятия у вызывающего)', () => {
    expect(classifyFailure({ status: NOT_FOUND })).toEqual({
      kind: 'gone', needsAuth: false, quarantine: false,
    });
  });

  it.each([
    NETWORK,
    SERVER_ERROR,
    SERVICE_UNAVAILABLE,
  ])('%s (сеть/5xx) → обычный повтор, НЕ карантин', (status) => {
    expect(classifyFailure({ status })).toEqual({
      kind: 'retry', needsAuth: false, quarantine: false,
    });
  });

  it('карантинных статусов ровно три: 400, 403, 422', () => {
    expect([...QUARANTINE_STATUSES].sort((a, b) => a - b)).toEqual([BAD_REQUEST, FORBIDDEN, UNPROCESSABLE]);
  });
});

describe('retryPolicy — вспомогательные правила', () => {
  it('looksLikeAuth: 401 всегда, 403 только по тексту, остальное нет', () => {
    expect(looksLikeAuth(UNAUTHORIZED)).toBe(true);
    expect(looksLikeAuth(FORBIDDEN, EXPIRED_TOKEN)).toBe(true);
    expect(looksLikeAuth(FORBIDDEN, PLAIN_DENIED)).toBe(false);
    expect(looksLikeAuth(SERVER_ERROR, EXPIRED_TOKEN)).toBe(false);
    expect(looksLikeAuth(NETWORK)).toBe(false);
  });

  it('failureText разворачивает вложенную ошибку клиента: detail → message → title', () => {
    expect(failureText({ error: { status: 400, detail: 'bad body' } })).toBe('bad body');
    expect(failureText(new Error('boom'))).toBe('boom');
    expect(failureText({ title: 'Validation Error' })).toBe('Validation Error');
    expect(failureText('plain text')).toBe('plain text');
  });

  it('isQuarantined: только отметка stuckAt', () => {
    expect(isQuarantined({ stuckAt: 1 })).toBe(true);
    expect(isQuarantined({})).toBe(false);
    expect(isQuarantined({ stuckAt: undefined })).toBe(false);
  });
});
