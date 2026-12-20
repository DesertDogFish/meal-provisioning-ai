// k5894: инструменты жизненного цикла улучшения (§15.6) -
// improvement_list / improvement_choose / improvement_close.
//
// Путь выбирает и закрывает оркестратор или владелец: агент потока только читает список.
// Выбор пути - решение с последствиями (инжект занимает бюджет, карточка меняет доску),
// поэтому воркер его не делает. Инструменты тонкие: валидация аргументов здесь, переходы
// и инварианты - в store (lib/store/improvements.mjs) и сервисе (lib/services/improvements.mjs).
import {
  chooseImprovementPath, closeImprovement, listImprovements,
} from '../services/improvements.mjs';
import { IMPROVEMENT_PATHS, IMPROVEMENT_STATUSES } from '../store/improvements.mjs';

/** Акторы инструмента (§16.1): читать список может любой, решать - оркестратор/владелец. */
export const IMPROVEMENT_ACTORS = Object.freeze(['user', 'lead', 'agent']);

export const ERROR_CODES = Object.freeze({
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  CONFIG: 'CONFIG',
  FAILED: 'FAILED',
});

export class ImprovementToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ImprovementToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new ImprovementToolError(code, message);
};

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const requireArgs = (args, name) => {
  if (!isPlainObject(args)) fail(ERROR_CODES.INVALID_ARGUMENT, name + ': аргументы - объект');
  return args;
};

const requireId = (value, name) => {
  if (!Number.isInteger(value) || value < 1) fail(ERROR_CODES.INVALID_ARGUMENT, name + ': целый id кандидата >= 1');
  return value;
};

const optionalText = (value, name) => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string' || !value.trim()) fail(ERROR_CODES.INVALID_ARGUMENT, name + ': непустая строка или пропуск');
  return value.trim();
};

/** Отказ сервиса/стора -> код инструмента: типовая ошибка аргументов отдельно от сбоя. */
const fromError = (action, error) => {
  if (error instanceof ImprovementToolError) throw error;
  if (error instanceof TypeError || error instanceof RangeError) {
    throw new ImprovementToolError(ERROR_CODES.INVALID_ARGUMENT, action + ': ' + error.message);
  }
  throw new ImprovementToolError(ERROR_CODES.FAILED, action + ': ' + (error?.message ?? String(error)));
};

/**
 * Инструменты улучшений над одним хранилищем.
 *
 * @param {{store: object, actor?: 'user'|'lead'|'agent'}} params
 *   store - результат openStore; actor - кто вызывает (§16.1).
 */
export function createImprovementTools({ store, actor = 'lead' } = {}) {
  if (!store || typeof store.improvements?.list !== 'function') {
    fail(ERROR_CODES.CONFIG, 'createImprovementTools.store: нужен открытый store с репозиторием improvements');
  }
  if (!IMPROVEMENT_ACTORS.includes(actor)) {
    fail(ERROR_CODES.INVALID_ARGUMENT, 'createImprovementTools.actor: один из ' + IMPROVEMENT_ACTORS.join(', '));
  }

  /** Путь и закрытие - решение оркестратора/владельца; агент потока только читает. */
  const requireManager = (action) => {
    if (actor === 'user' || actor === 'lead') return;
    fail(ERROR_CODES.INVALID_ARGUMENT,
      action + ': решает оркестратор или владелец, агент потока только improvement_list');
  };

  return Object.freeze({
    /** Список кандидатов с фильтрами и числами по статусам. */
    improvementList(args = {}) {
      const { status, path: pathValue, limit } = requireArgs(args, 'improvement_list');
      if (status !== undefined && status !== null && !IMPROVEMENT_STATUSES.includes(status)) {
        fail(ERROR_CODES.INVALID_ARGUMENT,
          'improvement_list.status: одно из ' + IMPROVEMENT_STATUSES.join(', ') + ', получено «' + String(status) + '»');
      }
      if (pathValue !== undefined && pathValue !== null && !IMPROVEMENT_PATHS.includes(pathValue)) {
        fail(ERROR_CODES.INVALID_ARGUMENT,
          'improvement_list.path: одно из ' + IMPROVEMENT_PATHS.join(', ') + ', получено «' + String(pathValue) + '»');
      }
      if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) {
        fail(ERROR_CODES.INVALID_ARGUMENT, 'improvement_list.limit: целое >= 1');
      }
      return {
        ok: true,
        candidates: listImprovements({ store, status, path: pathValue, limit }),
        counts: store.improvements.counts(),
      };
    },

    /** Ровно один путь + пре-регистрация метрики/окна; бюджет инжекта проверяется до записи. */
    improvementChoose(args = {}) {
      const { id, path: pathValue, ref, metric, windowFrom, windowTo } = requireArgs(args, 'improvement_choose');
      requireManager('improvement_choose');
      const candidateId = requireId(id, 'improvement_choose.id');
      if (!IMPROVEMENT_PATHS.includes(pathValue)) {
        fail(ERROR_CODES.INVALID_ARGUMENT, 'improvement_choose.path: одно из ' + IMPROVEMENT_PATHS.join(', '));
      }
      const pathRef = optionalText(ref, 'improvement_choose.ref');
      if (!pathRef) fail(ERROR_CODES.INVALID_ARGUMENT, 'improvement_choose.ref: непустая строка обязательна');
      try {
        return chooseImprovementPath({
          store,
          id: candidateId,
          path: pathValue,
          ref: pathRef,
          metric: optionalText(metric, 'improvement_choose.metric'),
          windowFrom: optionalText(windowFrom, 'improvement_choose.windowFrom'),
          windowTo: optionalText(windowTo, 'improvement_choose.windowTo'),
          actor,
        });
      } catch (error) {
        return fromError('improvement_choose', error);
      }
    },

    /** Оценка эффекта или ручной архив с эпитафией (идемпотентно по закрытому). */
    improvementClose(args = {}) {
      const { id, epitaph } = requireArgs(args, 'improvement_close');
      requireManager('improvement_close');
      const candidateId = requireId(id, 'improvement_close.id');
      const reason = optionalText(epitaph, 'improvement_close.epitaph');
      try {
        return { ok: true, ...closeImprovement({ store, id: candidateId, epitaph: reason, actor }) };
      } catch (error) {
        return fromError('improvement_close', error);
      }
    },
  });
}
