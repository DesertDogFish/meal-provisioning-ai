/**
 * k6009: инструмент review_fix - штатная правка/удаление ошибочного вердикта ревью.
 *
 * Вердикт нельзя исправить перезаписью: review_verdict - событие журнала (append-only),
 * а guard читает ВСЕ approve-строки. Поэтому ошибочная строка (например, approve без
 * commitRef) правится адресно по id события: commitRef перезаписывается или строка
 * удаляется, а аудит review_row_changed сохраняет before/after в той же транзакции.
 *
 * Слой не пишет SQL: правила адресации - lib/services/reviews.mjs, сама правка -
 * store.reviews. Мутирует оркестратор и владелец; агенту-исполнителю правка чужих
 * вердиктов запрещена (автор вердикта не исправляет себя сам).
 */
import path from 'node:path';

import { fixReviewRow, gitCommitExists } from '../services/reviews.mjs';

export const ERROR_CODES = Object.freeze({
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  FORBIDDEN: 'FORBIDDEN',
  CONFIG: 'CONFIG',
});

export class ReviewToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ReviewToolError';
    this.code = code;
  }
}

const fail = (code, message) => {
  throw new ReviewToolError(code, message);
};

/** Акторы, которым разрешена правка вердиктов: оркестратор и владелец. */
export const REVIEW_MUTATOR_ACTORS = Object.freeze(['lead', 'user']);

/**
 * Инструменты журнала ревью над проектом.
 *
 * @param {{store?: object, root: string, actor?: 'user'|'lead'|'agent'|'system',
 *   commitExists?: (commit: string) => boolean}} params
 *   store - открытый store (нужен журнал ревью); root - корень проекта, в нём
 *   проверяется коммит; commitExists - подмена git-проверки в тестах.
 */
export function createReviewTools({ store = null, root, actor = 'lead', commitExists = null } = {}) {
  if (typeof root !== 'string' || !root.trim()) fail(ERROR_CODES.CONFIG, 'createReviewTools.root: корень проекта обязателен');
  const projectRoot = path.resolve(root);
  const requireMutator = (tool) => {
    if (!REVIEW_MUTATOR_ACTORS.includes(actor)) {
      fail(ERROR_CODES.FORBIDDEN, tool + ': вердикты правит оркестратор или владелец, не «' + actor + '»');
    }
  };

  /**
   * review_fix({card, eventId, commitRef?, remove?}): правка или удаление вердикта по id.
   * Проверки (карточка события, вид события, коммит в git) - общий сервис с CLI.
   */
  const reviewFix = (args = {}) => {
    requireMutator('review_fix');
    if (!store) fail(ERROR_CODES.CONFIG, 'review_fix: нужен открытый store');
    try {
      return fixReviewRow({
        store,
        eventId: args.eventId,
        card: args.card,
        commitRef: args.commitRef ?? null,
        remove: args.remove === true,
        commitExists: commitExists ?? ((commit) => gitCommitExists(commit, { cwd: projectRoot })),
        actor: actor === 'user' ? 'user' : 'lead',
      });
    } catch (error) {
      if (error instanceof ReviewToolError) throw error;
      fail(ERROR_CODES.INVALID_ARGUMENT, error.message);
    }
  };

  return Object.freeze({ reviewFix });
}
