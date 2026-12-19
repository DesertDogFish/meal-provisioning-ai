/**
 * k5805: guard_check - вердикт process-guard из пакета, без scripts/ проекта.
 *
 * Инструмент тонкий: валидирует аргументы, зовёт runGuard от корня сессии и
 * фильтрует проблемы секцией. Правила живут в lib/guard, не здесь.
 */
import path from 'node:path';

import { GUARD_SECTIONS, runGuard } from '../guard/index.mjs';

/** Отказ инструмента: неизвестная секция или сбой чтения аргументов. */
export class GuardToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GuardToolError';
    this.code = code;
  }
}

/**
 * Корень проекта для прогона: cwd сессии (guard сам сведёт linked worktree к главному
 * checkout), иначе корень workspace из store.
 */
function projectRootOf(exec, fallback) {
  const cwd = exec?.agent?.session?.header?.cwd;
  if (typeof cwd === 'string' && cwd.trim() !== '') return path.resolve(cwd);
  return fallback;
}

/**
 * Фабрика guard-инструментов.
 *
 * @param {object} params
 *   root - корень workspace (fallback, когда у exec нет cwd);
 *   exec - контекст вызова DSH;
 *   run - прогон guard (подмена в тестах).
 */
export function createGuardTools({ root, exec, run = runGuard } = {}) {
  const projectRoot = () => projectRootOf(exec, root);
  return {
    /**
     * guard_check({strict?, ci?, section?}) -> {ok, problems[], passedChecks[]}.
     * strict/ci прокидываются в guard как у CLI; section фильтрует проблемы.
     */
    async guardCheck(args = {}) {
      const section = args.section;
      if (section !== undefined && !GUARD_SECTIONS.includes(section)) {
        throw new GuardToolError('INVALID_ARGUMENT', 'section "' + section + '" неизвестна; есть: ' + GUARD_SECTIONS.join(', '));
      }
      const root = projectRoot();
      if (!root) throw new GuardToolError('NO_WORKSPACE', 'guard_check требует корень проекта');
      const result = run({ root, strict: args.strict === true, ci: args.ci === true, write: () => {} });
      const problems = section ? result.problems.filter((problem) => problem.section === section) : result.problems;
      return { ok: problems.length === 0, problems, passedChecks: result.ok };
    },
  };
}
