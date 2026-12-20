/**
 * k5984: pre-commit проверка staged ⊆ файлы активных карточек (только продуктовые пути).
 *
 * Перенесена из продуктового scripts/check-staged-scope.mjs (k5928): доска - store, а не
 * .dsh-kanban.json, файл задачи - сама карточка (её note со строкой «файлы:»).
 * Override: DSH_OWNER_COMMIT_REASON="<причина>" - печатается в лог хука, exit 0.
 * Причина обязательна: пустая строка override не работает.
 */
import { execFileSync } from 'node:child_process';

import { parseAllowedFiles, stagedScopeProblems } from './staged-scope.mjs';
import { openStore } from '../store/index.mjs';
import { resolveDbPath } from '../store/db.mjs';

export const OVERRIDE_ENV = 'DSH_OWNER_COMMIT_REASON';
/** Семантические id колонок «в работе»: flow-пресеты продукта (§6.2). */
export const ACTIVE_COLUMN_IDS = Object.freeze(['in_progress', 'review']);
/** Названия тех же колонок: у старых досок id произвольные (c2/c3). */
export const ACTIVE_COLUMN_TITLES = Object.freeze(['in progress', 'review']);

/**
 * Карточка в работе: колонка по семантическому id или по названию.
 * @param {object} card карточка store.
 * @param {object[]} columns колонки store ({id, title}).
 * @returns {boolean}
 */
export function isActiveCard(card, columns = []) {
  const id = String(card?.columnId ?? '');
  if (ACTIVE_COLUMN_IDS.includes(id)) return true;
  const title = String(columns.find((column) => column.id === id)?.title ?? '').trim().toLowerCase();
  return ACTIVE_COLUMN_TITLES.includes(title);
}

/** staged-файлы из git; null - git недоступен (проверка пропускается, как в продукте). */
export function stagedFiles() {
  try {
    return execFileSync('git', ['diff', '--cached', '--name-only'], { encoding: 'utf8' })
      .split(/\r?\n/).filter(Boolean);
  } catch {
    return null;
  }
}

/**
 * Разрешённые шаблоны файлов активных карточек из store: строки «файлы:» их note
 * (бриф собирается из карточки, поэтому тот же список приходит и в нём).
 * [] - store недоступен: продуктовые пути блокируются с подсказкой.
 */
export function activePatterns({ storeFile } = {}) {
  let store;
  try {
    store = openStore({ file: resolveDbPath({ file: storeFile }) });
    const columns = store.columns.list();
    const patterns = store.cards.list()
      .filter((card) => isActiveCard(card, columns))
      .flatMap((card) => parseAllowedFiles(card.note ?? ''));
    return [...new Set(patterns)];
  } catch {
    return [];
  } finally {
    store?.close();
  }
}

/**
 * Решение гейта: код возврата и строки отчёта. Без process.exit - тестируется целиком.
 * @param {{env?: object, git?: () => string[]|null, patterns?: () => string[]}} options
 * @returns {{code: number, lines: string[]}}
 */
export function gate({ env = process.env, git = stagedFiles, patterns = activePatterns } = {}) {
  const override = String(env[OVERRIDE_ENV] ?? '').trim();
  if (override) return { code: 0, lines: ['staged-scope: override владельца: ' + override] };
  const staged = git();
  if (staged === null) return { code: 0, lines: ['staged-scope: git недоступен - проверка пропущена'] };
  const { blocked } = stagedScopeProblems({ staged, allowedPatterns: patterns() });
  if (!blocked.length) return { code: 0, lines: [] };
  return {
    code: 1,
    lines: [
      'staged вне файлов активных карточек (In Progress/Review):',
      ...blocked.map((file) => '  ' + file),
      'Убери из staged: git restore --staged <файл> - коммить только явными путями своей карточки.',
      'Свой файл не в списке «файлы:» задачи? Добавь его туда. Осознанный override: ' + OVERRIDE_ENV + '="<причина>"',
    ],
  };
}

/** CLI: печать решения и код возврата (bin/cli ставит exitCode). */
export function main(options = {}) {
  const result = gate(options);
  for (const line of result.lines) {
    if (result.code === 0) console.log(line);
    else console.error(line);
  }
  return result.code;
}
