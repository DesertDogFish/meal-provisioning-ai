/**
 * k5805: guard_check - вердикт process-guard из пакета, без scripts/ проекта.
 *
 * Инструмент тонкий: валидирует аргументы, зовёт runGuard от корня сессии и
 * фильтрует проблемы секцией. Правила живут в lib/guard, не здесь.
 */
import path from 'node:path';

import { GUARD_SECTIONS, runGuard } from '../guard/index.mjs';
import { appendGuardHits } from '../guard/hits.mjs';
import { mainCheckoutRoot } from '../session-files.mjs';
import { refreshSessionLiveness } from '../services/agent-live.mjs';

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

/** Кто вызвал guard_check: user из панели, lead или агент потока (та же классификация, что у actorkind). */
function callerOf(exec) {
  const session = exec?.agent?.session;
  if (!session) return { actor: 'user', agent: null };
  const header = session.header ?? {};
  const isChild = header.origin === 'subagent'
    || header.parentSession !== undefined
    || (Number.isInteger(header.delegationDepth) && header.delegationDepth > 0);
  if (!isChild) return { actor: 'lead', agent: null };
  const name = header.id ?? session.id ?? exec?.agent?.id ?? null;
  return { actor: 'agent', agent: typeof name === 'string' && name.trim() ? name.trim() : null };
}

/**
 * Фабрика guard-инструментов.
 *
 * @param {object} params
 *   root - корень workspace (fallback, когда у exec нет cwd);
 *   exec - контекст вызова DSH;
 *   run - прогон guard (подмена в тестах);
 *   liveAgents - адаптер живых субагентов сессии: перед прогоном обновляет снимок,
 *   чтобы guard/drift видел running-агентов, а не только давность metrics-raw.
 */
export function createGuardTools({ root, exec, run = runGuard, liveAgents = null, store = null } = {}) {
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
      if (liveAgents && typeof liveAgents.list === 'function') {
        try {
          // k5932: свой heartbeat в общий store + снимок объединением всех сессий.
          await refreshSessionLiveness({ store, adapter: liveAgents, root: mainCheckoutRoot(root) });
        } catch (error) {
          if (error?.name === 'AbortError') throw error;
          // Сбой снимка не валит guard: живость просто не доказана, остаётся порог по давности.
        }
      }
      const result = run({ root, strict: args.strict === true, ci: args.ci === true, write: () => {} });
      if (store && typeof store.events?.append === 'function' && Array.isArray(result.problems) && result.problems.length) {
        const caller = callerOf(exec);
        appendGuardHits({
          store, problems: result.problems, actor: caller.actor, agent: caller.agent, rulesVersion: '1',
        });
      }
      const problems = section ? result.problems.filter((problem) => problem.section === section) : result.problems;
      return { ok: problems.length === 0, problems, passedChecks: result.ok };
    },
  };
}
