#!/usr/bin/env node
/**
 * process-14.12: pre-commit проверка staged ⊆ файлы активных карточек (только продуктовые пути).
 *   node scripts/check-staged-scope.mjs
 * Override: DSH_OWNER_COMMIT_REASON="<причина>" — печатается в лог хука, exit 0.
 * Причина обязательна: пустая строка override не работает.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

import { boardPath } from '../dsh-orchestrator/lib/guard/lib/board.mjs';
import { parseAllowedFiles, stagedScopeProblems } from '../dsh-orchestrator/lib/process/staged-scope.mjs';

const overrideReason = String(process.env.DSH_OWNER_COMMIT_REASON ?? '').trim();
if (overrideReason) {
  console.log('staged-scope: override владельца: ' + overrideReason);
  process.exit(0);
}

let staged = [];
try {
  staged = execFileSync('git', ['diff', '--cached', '--name-only'], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
} catch {
  console.log('staged-scope: git недоступен — проверка пропущена');
  process.exit(0);
}

let allowed = [];
try {
  const board = JSON.parse(fs.readFileSync(boardPath(), 'utf8'));
  const active = (board.cards ?? []).filter((c) => c.columnId === 'c2' || c.columnId === 'c3');
  for (const c of active) {
    const file = String(c.note ?? '').match(/tasks\/[A-Za-z0-9_./-]+\.md/)?.[0];
    if (!file || !fs.existsSync(file)) continue;
    allowed.push(...parseAllowedFiles(fs.readFileSync(file, 'utf8')));
  }
} catch { /* доска недоступна — active пуст, продуктовые пути заблокируются с подсказкой */ }

const { blocked } = stagedScopeProblems({ staged, allowedPatterns: allowed });
if (blocked.length) {
  console.error('staged вне файлов активных карточек (In Progress/Review):');
  for (const f of blocked) console.error('  ' + f);
  console.error('Убери из staged: git restore --staged <файл> — коммить только явными путями своей карточки.');
  console.error('Свой файл не в списке «файлы:» задачи? Добавь его туда. Осознанный override: DSH_OWNER_COMMIT_REASON="<причина>"');
  process.exit(1);
}
